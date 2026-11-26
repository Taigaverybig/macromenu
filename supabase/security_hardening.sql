-- ============================================================================
-- MacroMenu — Security hardening: close three RLS gaps + add abuse bounds
-- ============================================================================
-- Run this once in the Supabase SQL editor, after groups_v2.sql,
-- coach_mode.sql, group_chat.sql, and saved_recipes.sql (needs
-- user_profiles, coach_messages, recipes, group_messages, and
-- saved_recipes to already exist). Safe to run on an already-provisioned
-- project — every statement is idempotent (drop-if-exists / guarded DO
-- blocks).
--
-- Three real gaps this closes:
--
-- 1. user_profiles' old `update_own_profile` policy was `using (auth.uid() =
--    id)` with no WITH CHECK and no column restriction. RLS only ever
--    restricts *which rows* you can touch, never *which columns* — so any
--    signed-in user could call `.update({ account_type: 'admin', coach_code:
--    '...' })` on their own row directly from the client SDK and grant
--    themselves coach/admin status, bypassing the signup-time choice and the
--    manual SQL-editor grant process in DOCUMENTATION.md §10 entirely.
--    Fixed by removing ALL direct insert/update policies on user_profiles and
--    replacing them with a single security-definer RPC, upsert_profile(),
--    that enforces "account_type/coach_code are set once, at creation, and
--    never touched again" server-side — the same security-definer pattern
--    already used everywhere else in this schema for privileged writes.
--
-- 2. coach_messages' `recipient_marks_read` policy had the identical shape of
--    bug: `using (... and sender_id != auth.uid())`, no WITH CHECK. A message
--    recipient could rewrite `body`/`shared_recipe`/`sent_at` on a message
--    they received, not just flip `read_at` — retroactively tampering with
--    what the other party appears to have said. Fixed the same way: drop the
--    policy, add a narrow mark_thread_read() RPC that can only ever set
--    read_at.
--
-- 3. recipes' RLS scopes every operation to "any member of this group" with
--    no ownership check — intentional for the "shared kitchen" editing model
--    (any member can already edit/delete any teammate's recipe via the UI),
--    but it also let a malicious member rewrite a recipe's creator_id/
--    creator_name/creator_avatar to impersonate a different member as the
--    author. Fixed narrowly with a trigger that pins those three columns to
--    the real actor and leaves every other column freely editable by any
--    member, preserving the existing collaborative UX.
--
-- Plus: size/length bounds on free-text and blob columns that had none
-- before (client-side maxLength only, trivially bypassed via direct API
-- calls).
-- ============================================================================

-- ── 1. user_profiles: close the self-escalation path ────────────────────────

drop policy if exists "upsert_own_profile" on public.user_profiles;
drop policy if exists "update_own_profile" on public.user_profiles;
-- select_own_profile (and coach_mode.sql's linked_parties_select_profile)
-- are untouched — reads are fine as they were. No insert/update policy is
-- left on the table at all: every write must go through the RPC below.

create or replace function public.upsert_profile(
  p_name text,
  p_avatar text,
  p_profile_data jsonb,
  p_favorites text[],
  p_account_type text default null,
  p_coach_code text default null
)
returns void
language plpgsql security definer as $$
declare
  v_exists boolean;
begin
  select exists(select 1 from public.user_profiles where id = auth.uid()) into v_exists;

  if v_exists then
    -- Existing account: account_type/coach_code are never touched here,
    -- however the caller's local profile object was built — closing the
    -- loophole regardless of what the client sends.
    update public.user_profiles
    set name = p_name, avatar = p_avatar, profile_data = p_profile_data,
        favorites = p_favorites, updated_at = now()
    where id = auth.uid();
  else
    insert into public.user_profiles (id, name, avatar, profile_data, favorites, account_type, coach_code, updated_at)
    values (
      auth.uid(), p_name, p_avatar, p_profile_data, p_favorites,
      coalesce(nullif(p_account_type, ''), 'normal'), p_coach_code, now()
    );
  end if;
end; $$;

revoke execute on function public.upsert_profile(text, text, jsonb, text[], text, text) from public;
grant execute on function public.upsert_profile(text, text, jsonb, text[], text, text) to authenticated;

-- ── 2. coach_messages: close the read-receipt tampering path ───────────────

drop policy if exists "recipient_marks_read" on public.coach_messages;
-- No update policy left — mark_thread_read() is the only way to touch an
-- existing message, and it can only ever set read_at.

create or replace function public.mark_thread_read(p_coach_id uuid, p_client_id uuid)
returns void
language plpgsql security definer as $$
begin
  if auth.uid() not in (p_coach_id, p_client_id) then
    raise exception 'Not authorized';
  end if;
  update public.coach_messages
  set read_at = now()
  where coach_id = p_coach_id and client_id = p_client_id
    and sender_id != auth.uid() and read_at is null;
end; $$;

revoke execute on function public.mark_thread_read(uuid, uuid) from public;
grant execute on function public.mark_thread_read(uuid, uuid) to authenticated;

-- ── 3. recipes: pin authorship so it can't be spoofed ───────────────────────

create or replace function public.enforce_recipe_creator()
returns trigger
language plpgsql as $$
declare
  v_name   text;
  v_avatar text;
begin
  if tg_op = 'INSERT' then
    -- Looking up the caller's own profile row is always allowed under
    -- user_profiles' own select_own_profile policy (id = auth.uid()), so this
    -- doesn't need to be security definer.
    select name, avatar into v_name, v_avatar from public.user_profiles where id = auth.uid();
    new.creator_id     := auth.uid();
    new.creator_name   := coalesce(v_name, new.creator_name);
    new.creator_avatar := v_avatar;
  elsif tg_op = 'UPDATE' then
    -- Authorship never changes after creation, regardless of what an update
    -- payload tries to set it to — every other column remains freely
    -- editable by any group member, matching the existing collaborative UX.
    new.creator_id     := old.creator_id;
    new.creator_name   := old.creator_name;
    new.creator_avatar := old.creator_avatar;
  end if;
  return new;
end; $$;

drop trigger if exists trg_enforce_recipe_creator on public.recipes;
create trigger trg_enforce_recipe_creator
  before insert or update on public.recipes
  for each row execute function public.enforce_recipe_creator();

-- ── 4. Abuse/storage bounds on free-text and blob columns ───────────────────

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'group_messages_body_length') then
    alter table public.group_messages add constraint group_messages_body_length check (char_length(body) <= 4000);
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'coach_messages_body_length') then
    alter table public.coach_messages add constraint coach_messages_body_length check (char_length(body) <= 4000);
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'recipes_description_length') then
    alter table public.recipes add constraint recipes_description_length check (char_length(description) <= 10000);
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'recipes_image_size') then
    alter table public.recipes add constraint recipes_image_size check (image is null or char_length(image) <= 3000000);
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'coach_shared_recipes_data_size') then
    alter table public.coach_shared_recipes add constraint coach_shared_recipes_data_size check (pg_column_size(recipe_data) <= 3000000);
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'coach_messages_shared_recipe_size') then
    alter table public.coach_messages add constraint coach_messages_shared_recipe_size check (shared_recipe is null or pg_column_size(shared_recipe) <= 3000000);
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'group_messages_shared_recipe_size') then
    alter table public.group_messages add constraint group_messages_shared_recipe_size check (shared_recipe is null or pg_column_size(shared_recipe) <= 3000000);
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'saved_recipes_data_size') then
    alter table public.saved_recipes add constraint saved_recipes_data_size check (pg_column_size(recipe_data) <= 3000000);
  end if;
end $$;
