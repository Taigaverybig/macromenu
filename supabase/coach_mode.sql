-- ============================================================================
-- MacroMenu — Coach Mode: account types, coach/client pairing, daily food log,
-- coach recipe sharing (+ video links), 1:1 messaging
-- ============================================================================
-- Run this once in the Supabase SQL editor, after groups_v2.sql.
--
-- Same pattern as groups_v2.sql: plain RLS for simple ownership checks,
-- security definer RPC functions only where an action needs to check
-- *someone else's* role/relationship atomically (accepting a link request).
-- Sending a recipe or logging a meal is just "insert a row you're allowed
-- to insert," so those go through normal RLS-checked inserts, no RPC.
-- ============================================================================

-- ── 1. Account type + coach code ────────────────────────────────────────────
-- 'admin' is a testing-only account type: it gets both the Coach Dashboard
-- and the normal "link to a coach" flow at once, so one account can exercise
-- every account-type-gated feature.
alter table public.user_profiles
  add column if not exists account_type text not null default 'normal' check (account_type in ('normal', 'coach', 'admin')),
  add column if not exists coach_code   text unique;   -- set client-side for 'coach' and 'admin' accounts

-- ── 2. coach_links / coach_link_requests ────────────────────────────────────
-- Mirrors group_members / group_join_requests from groups_v2.sql, but for a
-- simple 1-coach-to-many-clients relationship (no roles, no slot limits).
create table public.coach_links (
  id        uuid primary key default gen_random_uuid(),
  coach_id  uuid not null references auth.users(id) on delete cascade,
  client_id uuid not null references auth.users(id) on delete cascade,
  linked_at timestamptz not null default now(),
  unique (coach_id, client_id)
);

create table public.coach_link_requests (
  id           uuid primary key default gen_random_uuid(),
  coach_id     uuid not null references auth.users(id) on delete cascade,
  client_id    uuid not null references auth.users(id) on delete cascade,
  status       text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  requested_at timestamptz not null default now(),
  resolved_at  timestamptz
);
create unique index one_pending_coach_request
  on public.coach_link_requests (coach_id, client_id) where (status = 'pending');

alter table public.coach_links         enable row level security;
alter table public.coach_link_requests enable row level security;

create policy "parties_select_links" on public.coach_links for select
  using (auth.uid() in (coach_id, client_id));
create policy "parties_delete_links" on public.coach_links for delete
  using (auth.uid() in (coach_id, client_id));   -- either side can unlink, no RPC needed

create policy "parties_select_requests" on public.coach_link_requests for select
  using (auth.uid() in (coach_id, client_id));

-- Coaches and their linked clients need to read each other's basic profile
-- (name/avatar/goals for the dashboard, name/avatar for messaging).
create policy "linked_parties_select_profile" on public.user_profiles for select
  using (exists (
    select 1 from public.coach_links l
    where (l.coach_id = auth.uid() and l.client_id = user_profiles.id)
       or (l.client_id = auth.uid() and l.coach_id = user_profiles.id)
  ));

create or replace function public.request_coach_link(p_coach_code text)
returns void
language plpgsql security definer as $$
declare v_coach_id uuid;
begin
  select id into v_coach_id from public.user_profiles
    where coach_code = upper(trim(p_coach_code)) and account_type in ('coach', 'admin');
  if v_coach_id is null then raise exception 'Invalid coach code'; end if;
  if v_coach_id = auth.uid() then raise exception 'Cannot link to yourself'; end if;
  if exists (select 1 from public.coach_links where coach_id = v_coach_id and client_id = auth.uid()) then
    raise exception 'Already linked to this coach';
  end if;
  insert into public.coach_link_requests (coach_id, client_id) values (v_coach_id, auth.uid())
  on conflict (coach_id, client_id) where (status = 'pending') do nothing;
end; $$;

create or replace function public.accept_coach_link(p_request_id uuid)
returns void
language plpgsql security definer as $$
declare v_coach_id uuid; v_client_id uuid;
begin
  select coach_id, client_id into v_coach_id, v_client_id
    from public.coach_link_requests where id = p_request_id and status = 'pending';
  if v_coach_id is null or v_coach_id != auth.uid() then raise exception 'Not authorized'; end if;
  insert into public.coach_links (coach_id, client_id) values (v_coach_id, v_client_id) on conflict do nothing;
  update public.coach_link_requests set status = 'accepted', resolved_at = now() where id = p_request_id;
end; $$;

create or replace function public.decline_coach_link(p_request_id uuid)
returns void
language plpgsql security definer as $$
begin
  update public.coach_link_requests set status = 'declined', resolved_at = now()
  where id = p_request_id and coach_id = auth.uid() and status = 'pending';
end; $$;

create or replace function public.cancel_coach_link_request(p_request_id uuid)
returns void
language plpgsql security definer as $$
begin
  update public.coach_link_requests set status = 'cancelled', resolved_at = now()
  where id = p_request_id and client_id = auth.uid() and status = 'pending';
end; $$;

revoke execute on function
  public.request_coach_link(text), public.accept_coach_link(uuid),
  public.decline_coach_link(uuid), public.cancel_coach_link_request(uuid)
from public;
grant execute on function
  public.request_coach_link(text), public.accept_coach_link(uuid),
  public.decline_coach_link(uuid), public.cancel_coach_link_request(uuid)
to authenticated;

-- ── 3. food_logs — the real "what did I eat" diary ─────────────────────────
create table public.food_logs (
  id        uuid primary key default gen_random_uuid(),
  user_id   uuid not null references auth.users(id) on delete cascade,
  log_date  date not null default (now() at time zone 'utc')::date,
  meal_slot text not null check (meal_slot in ('breakfast', 'lunch', 'dinner', 'snack')),
  name      text not null,
  calories  numeric not null default 0,
  protein   numeric not null default 0,
  carbs     numeric not null default 0,
  fat       numeric not null default 0,
  logged_at timestamptz not null default now()
);
alter table public.food_logs enable row level security;
-- Ships full old-row data on DELETE (not just the primary key), so the
-- postgres_changes filter `user_id=eq.*` used by store/foodLog.ts can
-- actually match delete events. The delete button also updates local state
-- directly (doesn't rely on this alone), but this keeps every subscriber —
-- e.g. the year-calendar heatmap — in sync too.
alter table public.food_logs replica identity full;

create policy "own_food_log" on public.food_logs for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "coach_reads_client_food_log" on public.food_logs for select
  using (exists (
    select 1 from public.coach_links where coach_id = auth.uid() and client_id = food_logs.user_id
  ));

-- ── 4. coach_shared_recipes — a coach pushing a recipe snapshot to one client
create table public.coach_shared_recipes (
  id          uuid primary key default gen_random_uuid(),
  coach_id    uuid not null references auth.users(id) on delete cascade,
  client_id   uuid not null references auth.users(id) on delete cascade,
  recipe_data jsonb not null,
  sent_at     timestamptz not null default now()
);
alter table public.coach_shared_recipes enable row level security;

create policy "parties_select_shared_recipes" on public.coach_shared_recipes for select
  using (auth.uid() in (coach_id, client_id));
create policy "coach_sends_to_own_client" on public.coach_shared_recipes for insert
  with check (coach_id = auth.uid() and exists (
    select 1 from public.coach_links l where l.coach_id = auth.uid() and l.client_id = coach_shared_recipes.client_id
  ));
create policy "parties_delete_shared_recipes" on public.coach_shared_recipes for delete
  using (auth.uid() in (coach_id, client_id));

-- ── 5. coach_messages — 1:1 chat ────────────────────────────────────────────
create table public.coach_messages (
  id            uuid primary key default gen_random_uuid(),
  coach_id      uuid not null references auth.users(id) on delete cascade,
  client_id     uuid not null references auth.users(id) on delete cascade,
  sender_id     uuid not null references auth.users(id),
  body          text not null,
  shared_recipe jsonb,   -- optional recipe snapshot the coach attached to this message
  sent_at       timestamptz not null default now(),
  read_at       timestamptz
);
alter table public.coach_messages enable row level security;

create policy "parties_select_messages" on public.coach_messages for select
  using (auth.uid() in (coach_id, client_id));
create policy "parties_send_messages" on public.coach_messages for insert
  with check (
    sender_id = auth.uid() and auth.uid() in (coach_id, client_id)
    and exists (
      select 1 from public.coach_links l
      where l.coach_id = coach_messages.coach_id and l.client_id = coach_messages.client_id
    )
  );
create policy "recipient_marks_read" on public.coach_messages for update
  using (auth.uid() in (coach_id, client_id) and sender_id != auth.uid());

-- ── 6. recipes: add the optional video link ─────────────────────────────────
alter table public.recipes add column if not exists video_url text;

-- ── 7. Realtime ───────────────────────────────────────────────────────────────
alter publication supabase_realtime add table public.coach_link_requests;
alter publication supabase_realtime add table public.coach_links;
alter publication supabase_realtime add table public.food_logs;
alter publication supabase_realtime add table public.coach_shared_recipes;
alter publication supabase_realtime add table public.coach_messages;
