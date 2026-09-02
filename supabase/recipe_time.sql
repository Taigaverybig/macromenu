-- ============================================================================
-- MacroMenu — Recipe total time: how long a dish takes to make, prep included
-- ============================================================================
-- Run this once in the Supabase SQL editor. Safe and idempotent — adds one
-- nullable column to the existing `recipes` table used by group mode.
-- ============================================================================

alter table public.recipes
  add column if not exists total_time_minutes integer;
