-- ============================================================================
-- MacroMenu — saved_recipes: lock down the previously wide-open RLS policy
-- ============================================================================
-- Run this once in the Supabase SQL editor, after groups_v2.sql (needs
-- is_group_member()). Safe on a fresh project (creates the table) and on an
-- existing one (just replaces the policy) — the `create table if not exists`
-- and `drop policy if exists` make this idempotent either way.
--
-- Background: this table was never checked into the repo as a migration —
-- DOCUMENTATION.md's schema reference reconstructed it from the columns
-- savedRecipes.ts reads/writes, and the policy that reconstruction described
-- was `using (true) with check (true)`: fully open. Any authenticated client
-- could read, overwrite, or delete any group's saved recipes, or insert a row
-- claiming to be saved by any profile_id/profile_name. This file replaces
-- that with real ownership + membership checks, matching every other table
-- in this schema.
-- ============================================================================

create table if not exists public.saved_recipes (
  id             uuid primary key default gen_random_uuid(),
  profile_id     uuid not null references auth.users(id) on delete cascade,
  profile_name   text not null default '',
  profile_avatar text,
  group_id       uuid references public.groups(id) on delete cascade,
  recipe_id      text not null,
  recipe_data    jsonb not null,
  saved_at       timestamptz default now()
);

alter table public.saved_recipes enable row level security;

drop policy if exists "open_saved_recipes" on public.saved_recipes;

-- Read: any member of the group the save belongs to (matches how the UI
-- builds the "who saved this" stack for everyone in the group).
create policy "members_select_saved_recipes" on public.saved_recipes for select
  using (group_id is not null and public.is_group_member(group_id, auth.uid()));

-- Write: only as yourself, and only into a group you actually belong to.
create policy "own_insert_saved_recipes" on public.saved_recipes for insert
  with check (
    profile_id = auth.uid()
    and group_id is not null
    and public.is_group_member(group_id, auth.uid())
  );

create policy "own_update_saved_recipes" on public.saved_recipes for update
  using (profile_id = auth.uid())
  with check (profile_id = auth.uid());

create policy "own_delete_saved_recipes" on public.saved_recipes for delete
  using (profile_id = auth.uid());

-- Guarded: a live project almost certainly already has this table in the
-- publication (plain `alter publication ... add table` errors if so).
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'saved_recipes'
  ) then
    alter publication supabase_realtime add table public.saved_recipes;
  end if;
end $$;
