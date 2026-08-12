-- ============================================================================
-- MacroMenu — Group chat: one shared 1:many message thread per group
-- ============================================================================
-- Run this once in the Supabase SQL editor, after groups_v2.sql AND after the
-- is_group_member() patch (see the message in this chat where that was
-- given, or supabase/groups_v2.sql — it must already exist before this runs).
-- ============================================================================

create table public.group_messages (
  id            uuid primary key default gen_random_uuid(),
  group_id      uuid not null references public.groups(id) on delete cascade,
  sender_id     uuid not null references auth.users(id),
  body          text not null,
  shared_recipe jsonb,   -- optional recipe snapshot suggested into the chat
  sent_at       timestamptz not null default now()
);

alter table public.group_messages enable row level security;

-- Reuses is_group_member() (from groups_v2.sql) so this doesn't need its own
-- self-referencing check — it just asks group_members, which already has a
-- safe, non-recursive answer to "is this user in this group."
create policy "members_select_group_messages" on public.group_messages for select
  using (public.is_group_member(group_id, auth.uid()));

create policy "members_send_group_messages" on public.group_messages for insert
  with check (sender_id = auth.uid() and public.is_group_member(group_id, auth.uid()));

alter publication supabase_realtime add table public.group_messages;
