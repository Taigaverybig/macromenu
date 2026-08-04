-- ============================================================================
-- MacroMenu — Groups v2: leader/co-leader roles, slot limits, join requests
-- ============================================================================
-- Run this once in the Supabase SQL editor (Dashboard → SQL Editor → New query).
--
-- This assumes the ORIGINAL group tables already exist (see the schema that
-- used to live in groupStore.ts's header comment): `groups` and `recipes`,
-- both with an open "using (true)" RLS policy, plus a flat `profiles` table.
--
-- This is a clean cutover, not a backwards-compatible migration:
--   - `profiles` is dropped entirely. It was keyed by the account's own id as
--     its primary key, so a user could only ever belong to ONE group at a
--     time in the data model (joining a second group silently overwrote
--     their row) — that's incompatible with real per-group roles, so it's
--     replaced by `group_members` (one row per group+user) joined against
--     the existing `user_profiles` table for display info (name/avatar/goals).
--   - `recipes.creator_id` / `saved_recipes.profile_id` need NO changes —
--     they already store the Supabase Auth user id, which is exactly what
--     `group_members.user_id` uses too.
--
-- If you have throwaway test groups you don't care about, uncomment this
-- first so `leader_id` can be safely backfilled/left null-free:
--   -- delete from public.recipes;
--   -- delete from public.groups;
-- ============================================================================

-- ── 1. Drop the old flat membership table ───────────────────────────────────
drop table if exists public.profiles cascade;

-- ── 2. groups: add ownership + settings ──────────────────────────────────────
alter table public.groups
  add column if not exists leader_id   uuid references auth.users(id),
  add column if not exists description text not null default '',
  add column if not exists max_members integer;  -- null = unlimited

-- ── 3. group_members — one row per (group, user), carries the role ─────────
create table public.group_members (
  id        uuid primary key default gen_random_uuid(),
  group_id  uuid not null references public.groups(id) on delete cascade,
  user_id   uuid not null references auth.users(id) on delete cascade,
  role      text not null default 'member' check (role in ('leader', 'co_leader', 'member')),
  joined_at timestamptz not null default now(),
  unique (group_id, user_id)
);

-- ── 4. group_join_requests — the pending-approval queue / notifications ────
create table public.group_join_requests (
  id           uuid primary key default gen_random_uuid(),
  group_id     uuid not null references public.groups(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  status       text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  requested_at timestamptz not null default now(),
  resolved_at  timestamptz,
  resolved_by  uuid references auth.users(id)
);

-- Only one *active* request per user per group; past ones are kept for history.
create unique index one_pending_request_per_user
  on public.group_join_requests (group_id, user_id) where (status = 'pending');

-- ── 5. Row-level security ────────────────────────────────────────────────────
alter table public.groups              enable row level security;
alter table public.group_members       enable row level security;
alter table public.group_join_requests enable row level security;

-- Helper for the two policies below: a security-definer function that reads
-- group_members WITHOUT going through group_members' own RLS. Without this,
-- group_members' select policy would need to query group_members to decide
-- whether you can query group_members — Postgres does not reliably resolve
-- that self-reference, and can fail with "infinite recursion detected in
-- policy for relation group_members". Wrapping the check in a function that
-- bypasses RLS (it's security definer, owned by a privileged role) breaks
-- the cycle. This is the pattern Supabase's own docs recommend for any
-- membership-table policy that needs to reference itself.
create or replace function public.is_group_member(p_group_id uuid, p_user_id uuid)
returns boolean
language sql security definer stable as $$
  select exists (
    select 1 from public.group_members
    where group_id = p_group_id and user_id = p_user_id
  );
$$;

-- groups: no direct lookup-by-code (that only happens inside the RPCs below,
-- so a signed-in user can't enumerate every private group that exists).
-- Members can read their own group's row.
drop policy if exists open_groups on public.groups;
create policy "members_select_group" on public.groups for select
  using (public.is_group_member(id, auth.uid()));

-- group_members: readable by fellow members of the same group only.
-- No insert/update/delete policy — all writes go through the functions below.
create policy "members_select_members" on public.group_members for select
  using (public.is_group_member(group_id, auth.uid()));

-- group_join_requests: see your own requests, or ones you can act on.
-- No insert/update policy — all writes go through the functions below.
create policy "select_own_or_actionable_requests" on public.group_join_requests for select
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.group_members m
      where m.group_id = group_join_requests.group_id
        and m.user_id = auth.uid()
        and m.role in ('leader', 'co_leader')
    )
  );

-- recipes: tighten from "anyone signed in" to "members of that group only".
drop policy if exists open_recipes on public.recipes;
create policy "members_all_recipes" on public.recipes for all
  using (exists (
    select 1 from public.group_members m
    where m.group_id = recipes.group_id and m.user_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.group_members m
    where m.group_id = recipes.group_id and m.user_id = auth.uid()
  ));

-- ── 6. Invite-code generator (moved server-side from groupStore.ts) ────────
create or replace function public.generate_group_code() returns text
language plpgsql as $$
declare
  chars  text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  result text := '';
begin
  for i in 1..6 loop
    result := result || substr(chars, floor(random() * length(chars) + 1)::int, 1);
  end loop;
  return result;
end; $$;

-- ── 7. Group management functions ────────────────────────────────────────────
-- All security definer: they run with elevated privilege so they can check
-- `auth.uid()`'s role against `group_members` and enforce it atomically
-- (e.g. the slot-limit check in accept_join_request can't race).

create or replace function public.create_group(p_name text, p_description text default '', p_max_members int default null)
returns table (id uuid, code text)
language plpgsql security definer as $$
declare
  v_id   uuid;
  v_code text := public.generate_group_code();
begin
  insert into public.groups (name, description, max_members, leader_id, code)
  values (coalesce(nullif(trim(p_name), ''), 'My Group'), coalesce(p_description, ''), p_max_members, auth.uid(), v_code)
  returning groups.id into v_id;

  insert into public.group_members (group_id, user_id, role) values (v_id, auth.uid(), 'leader');

  return query select v_id, v_code;
end; $$;

create or replace function public.request_to_join_group(p_code text)
returns void
language plpgsql security definer as $$
declare v_group_id uuid;
begin
  select g.id into v_group_id from public.groups g where g.code = upper(trim(p_code));
  if v_group_id is null then
    raise exception 'Invalid code';
  end if;
  if exists (select 1 from public.group_members where group_id = v_group_id and user_id = auth.uid()) then
    raise exception 'Already a member of this group';
  end if;
  insert into public.group_join_requests (group_id, user_id)
  values (v_group_id, auth.uid())
  on conflict (group_id, user_id) where (status = 'pending') do nothing;
end; $$;

create or replace function public.cancel_join_request(p_request_id uuid)
returns void
language plpgsql security definer as $$
begin
  update public.group_join_requests
  set status = 'cancelled', resolved_at = now(), resolved_by = auth.uid()
  where id = p_request_id and user_id = auth.uid() and status = 'pending';
end; $$;

create or replace function public.accept_join_request(p_request_id uuid)
returns void
language plpgsql security definer as $$
declare
  v_group_id uuid;
  v_user_id  uuid;
  v_max      int;
  v_count    int;
begin
  select group_id, user_id into v_group_id, v_user_id
  from public.group_join_requests where id = p_request_id and status = 'pending';

  if v_group_id is null then raise exception 'Request not found or already resolved'; end if;

  if not exists (
    select 1 from public.group_members
    where group_id = v_group_id and user_id = auth.uid() and role in ('leader', 'co_leader')
  ) then
    raise exception 'Not authorized';
  end if;

  select max_members into v_max from public.groups where id = v_group_id;
  select count(*) into v_count from public.group_members where group_id = v_group_id;
  if v_max is not null and v_count >= v_max then
    raise exception 'Group is full';
  end if;

  insert into public.group_members (group_id, user_id, role)
  values (v_group_id, v_user_id, 'member')
  on conflict (group_id, user_id) do nothing;

  update public.group_join_requests
  set status = 'accepted', resolved_at = now(), resolved_by = auth.uid()
  where id = p_request_id;
end; $$;

create or replace function public.decline_join_request(p_request_id uuid)
returns void
language plpgsql security definer as $$
declare v_group_id uuid;
begin
  select group_id into v_group_id from public.group_join_requests where id = p_request_id and status = 'pending';
  if v_group_id is null then raise exception 'Request not found or already resolved'; end if;
  if not exists (
    select 1 from public.group_members
    where group_id = v_group_id and user_id = auth.uid() and role in ('leader', 'co_leader')
  ) then
    raise exception 'Not authorized';
  end if;

  update public.group_join_requests
  set status = 'declined', resolved_at = now(), resolved_by = auth.uid()
  where id = p_request_id;
end; $$;

create or replace function public.promote_to_co_leader(p_group_id uuid, p_user_id uuid)
returns void
language plpgsql security definer as $$
begin
  if not exists (select 1 from public.groups where id = p_group_id and leader_id = auth.uid()) then
    raise exception 'Only the leader can promote members';
  end if;
  update public.group_members set role = 'co_leader'
  where group_id = p_group_id and user_id = p_user_id and role = 'member';
end; $$;

create or replace function public.demote_to_member(p_group_id uuid, p_user_id uuid)
returns void
language plpgsql security definer as $$
begin
  if not exists (select 1 from public.groups where id = p_group_id and leader_id = auth.uid()) then
    raise exception 'Only the leader can demote co-leaders';
  end if;
  update public.group_members set role = 'member'
  where group_id = p_group_id and user_id = p_user_id and role = 'co_leader';
end; $$;

create or replace function public.kick_member(p_group_id uuid, p_user_id uuid)
returns void
language plpgsql security definer as $$
declare
  v_caller_role text;
  v_target_role text;
begin
  select role into v_caller_role from public.group_members where group_id = p_group_id and user_id = auth.uid();
  select role into v_target_role from public.group_members where group_id = p_group_id and user_id = p_user_id;

  if v_target_role is null then raise exception 'Not a member'; end if;
  if p_user_id = auth.uid() then raise exception 'Use leave_group to remove yourself'; end if;
  if v_target_role = 'leader' then raise exception 'Cannot kick the leader'; end if;

  if v_caller_role = 'leader' then
    null; -- leader can kick co_leaders and members
  elsif v_caller_role = 'co_leader' and v_target_role = 'member' then
    null; -- co_leader can only kick plain members
  else
    raise exception 'Not authorized';
  end if;

  delete from public.group_members where group_id = p_group_id and user_id = p_user_id;
end; $$;

create or replace function public.transfer_leadership(p_group_id uuid, p_new_leader_id uuid)
returns void
language plpgsql security definer as $$
begin
  if not exists (select 1 from public.groups where id = p_group_id and leader_id = auth.uid()) then
    raise exception 'Only the leader can transfer leadership';
  end if;
  if not exists (select 1 from public.group_members where group_id = p_group_id and user_id = p_new_leader_id) then
    raise exception 'Target user is not a member of this group';
  end if;

  update public.group_members set role = 'co_leader' where group_id = p_group_id and user_id = auth.uid();
  update public.group_members set role = 'leader'    where group_id = p_group_id and user_id = p_new_leader_id;
  update public.groups set leader_id = p_new_leader_id where id = p_group_id;
end; $$;

create or replace function public.update_group_settings(p_group_id uuid, p_name text, p_description text, p_max_members int)
returns void
language plpgsql security definer as $$
begin
  if not exists (select 1 from public.groups where id = p_group_id and leader_id = auth.uid()) then
    raise exception 'Only the leader can edit group settings';
  end if;
  update public.groups
  set name        = coalesce(nullif(trim(p_name), ''), name),
      description = coalesce(p_description, description),
      max_members = p_max_members
  where id = p_group_id;
end; $$;

create or replace function public.delete_group(p_group_id uuid)
returns void
language plpgsql security definer as $$
begin
  if not exists (select 1 from public.groups where id = p_group_id and leader_id = auth.uid()) then
    raise exception 'Only the leader can delete the group';
  end if;
  delete from public.groups where id = p_group_id;
end; $$;

create or replace function public.leave_group(p_group_id uuid)
returns void
language plpgsql security definer as $$
begin
  if exists (select 1 from public.groups where id = p_group_id and leader_id = auth.uid()) then
    raise exception 'Transfer leadership before leaving';
  end if;
  delete from public.group_members where group_id = p_group_id and user_id = auth.uid();
end; $$;

-- Only signed-in users should ever call these (never `anon`).
revoke execute on function
  public.create_group(text, text, int),
  public.request_to_join_group(text),
  public.cancel_join_request(uuid),
  public.accept_join_request(uuid),
  public.decline_join_request(uuid),
  public.promote_to_co_leader(uuid, uuid),
  public.demote_to_member(uuid, uuid),
  public.kick_member(uuid, uuid),
  public.transfer_leadership(uuid, uuid),
  public.update_group_settings(uuid, text, text, int),
  public.delete_group(uuid),
  public.leave_group(uuid)
from public;

grant execute on function
  public.create_group(text, text, int),
  public.request_to_join_group(text),
  public.cancel_join_request(uuid),
  public.accept_join_request(uuid),
  public.decline_join_request(uuid),
  public.promote_to_co_leader(uuid, uuid),
  public.demote_to_member(uuid, uuid),
  public.kick_member(uuid, uuid),
  public.transfer_leadership(uuid, uuid),
  public.update_group_settings(uuid, text, text, int),
  public.delete_group(uuid),
  public.leave_group(uuid)
to authenticated;

-- ── 8. Realtime ───────────────────────────────────────────────────────────────
-- Powers the live "Requests" badge and the requester's live status updates.
alter publication supabase_realtime add table public.group_members;
alter publication supabase_realtime add table public.group_join_requests;
