/**
 * groupStore — Supabase-backed group, profile and recipe operations.
 *
 * Used only in group mode (when macromenu_group_id is a real UUID in localStorage).
 * In solo mode the regular recipes.ts / userProfiles.ts stores are used instead.
 *
 * Supabase table schema (run in the Supabase SQL editor):
 * ─────────────────────────────────────────────────────────────────────────────
 * -- Enable UUID extension (usually already enabled)
 * create extension if not exists "pgcrypto";
 *
 * create table public.groups (
 *   id uuid primary key default gen_random_uuid(),
 *   code text unique not null,
 *   name text not null,
 *   created_at timestamptz default now()
 * );
 *
 * create table public.profiles (
 *   id uuid primary key default gen_random_uuid(),
 *   group_id uuid references public.groups(id) on delete cascade not null,
 *   name text not null,
 *   avatar text,
 *   profile_data jsonb,
 *   favorites text[] default '{}',
 *   created_at timestamptz default now()
 * );
 *
 * create table public.recipes (
 *   id uuid primary key default gen_random_uuid(),
 *   group_id uuid references public.groups(id) on delete cascade not null,
 *   creator_id uuid references public.profiles(id) on delete set null,
 *   creator_name text not null default '',
 *   creator_avatar text,
 *   name text not null,
 *   description text not null default '',
 *   image text,
 *   category text not null default 'Dinner',
 *   servings integer not null default 1,
 *   ingredients jsonb not null default '[]',
 *   total_calories numeric not null default 0,
 *   total_protein numeric not null default 0,
 *   total_carbs numeric not null default 0,
 *   total_fat numeric not null default 0,
 *   created_at timestamptz default now()
 * );
 *
 * -- Row-level security: open to all anon users (group code acts as the secret)
 * alter table public.groups  enable row level security;
 * alter table public.profiles enable row level security;
 * alter table public.recipes  enable row level security;
 *
 * create policy "open_groups"   on public.groups   for all using (true) with check (true);
 * create policy "open_profiles" on public.profiles for all using (true) with check (true);
 * create policy "open_recipes"  on public.recipes  for all using (true) with check (true);
 *
 * -- Enable realtime on both tables (Supabase dashboard → Database → Replication)
 * -- OR run:
 * alter publication supabase_realtime add table public.recipes;
 * alter publication supabase_realtime add table public.profiles;
 * ─────────────────────────────────────────────────────────────────────────────
 */
import { useState, useEffect, useCallback } from 'react'
import { v4 as uuidv4 } from 'uuid'
import { supabase } from './supabase'
import { Recipe, UserProfile, ProfileData, Group } from '../types'
// UserProfile is used both for the members list and for upsertProfileToGroup

// ── Helpers: convert snake_case DB rows → camelCase app types ────────────────

function dbToRecipe(row: Record<string, unknown>): Recipe {
  return {
    id:             row.id as string,
    name:           row.name as string,
    description:    (row.description as string) ?? '',
    image:          (row.image as string | null) ?? null,
    category:       row.category as string,
    servings:       row.servings as number,
    ingredients:    (row.ingredients as Recipe['ingredients']) ?? [],
    totalCalories:  row.total_calories as number,
    totalProtein:   row.total_protein as number,
    totalCarbs:     row.total_carbs as number,
    totalFat:       row.total_fat as number,
    createdAt:      row.created_at as string,
    creatorId:      (row.creator_id as string | null) ?? undefined,
    creatorName:    (row.creator_name as string) || undefined,
    creatorAvatar:  (row.creator_avatar as string | null) ?? null,
  }
}

function dbToProfile(row: Record<string, unknown>): UserProfile {
  return {
    id:          row.id as string,
    name:        row.name as string,
    avatar:      (row.avatar as string | null) ?? null,
    profileData: (row.profile_data as ProfileData | null) ?? null,
    favorites:   (row.favorites as string[]) ?? [],
    createdAt:   row.created_at as string,
  }
}

// ── Code generator: 6-char uppercase + digits, no ambiguous chars ────────────

function generateCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let code = ''
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)]
  }
  return code
}

// ── Group CRUD (one-off async functions, not hooks) ──────────────────────────

/** Create a new group with a random invite code. Returns null if Supabase is not configured. */
export async function createGroup(name: string): Promise<Group | null> {
  if (!supabase) return null
  const code = generateCode()
  const { data, error } = await supabase
    .from('groups')
    .insert({ name: name || 'My Group', code })
    .select()
    .single()
  if (error || !data) { console.error('createGroup:', error); return null }
  return { id: data.id, name: data.name, code: data.code, createdAt: data.created_at }
}

/**
 * Upsert the local profile into a group's profiles table.
 * Called when joining/creating a group and whenever profile data changes.
 */
export async function upsertProfileToGroup(groupId: string, profile: UserProfile): Promise<void> {
  if (!supabase) return
  await supabase.from('profiles').upsert({
    id:           profile.id,
    group_id:     groupId,
    name:         profile.name,
    avatar:       profile.avatar,
    profile_data: profile.profileData,
    favorites:    profile.favorites,
  })
}

/** Look up a group by its invite code. Returns null if not found. */
export async function joinGroup(code: string): Promise<Group | null> {
  if (!supabase) return null
  const { data, error } = await supabase
    .from('groups')
    .select()
    .eq('code', code.trim().toUpperCase())
    .single()
  if (error || !data) return null
  return { id: data.id, name: data.name, code: data.code, createdAt: data.created_at }
}

// ── useGroupProfiles ─────────────────────────────────────────────────────────

/**
 * React hook: loads all profiles for a group from Supabase and keeps them
 * in sync via a realtime subscription.  Same return shape as useUserProfiles().
 */
export function useGroupProfiles(groupId: string) {
  const [profiles, setProfiles] = useState<UserProfile[]>([])
  const [loading, setLoading]   = useState(true)

  // Initial fetch + realtime subscription
  useEffect(() => {
    if (!supabase) { setLoading(false); return }

    supabase
      .from('profiles')
      .select('*')
      .eq('group_id', groupId)
      .order('created_at', { ascending: true })
      .then(({ data }) => {
        setProfiles((data ?? []).map(dbToProfile))
        setLoading(false)
      })

    const channel = supabase
      .channel(`profiles:${groupId}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'profiles',
        filter: `group_id=eq.${groupId}`,
      }, (payload) => {
        if (payload.eventType === 'INSERT') {
          const p = dbToProfile(payload.new as Record<string, unknown>)
          setProfiles(prev => prev.some(x => x.id === p.id) ? prev : [...prev, p])
        } else if (payload.eventType === 'UPDATE') {
          setProfiles(prev => prev.map(x =>
            x.id === (payload.new as Record<string, unknown>).id
              ? dbToProfile(payload.new as Record<string, unknown>)
              : x
          ))
        } else if (payload.eventType === 'DELETE') {
          setProfiles(prev => prev.filter(x => x.id !== (payload.old as Record<string, unknown>).id))
        }
      })
      .subscribe()

    return () => { supabase!.removeChannel(channel) }
  }, [groupId])

  // ── Mutators ────────────────────────────────────────────────────────────────

  const addProfile = useCallback(async (name: string, avatar: string | null): Promise<UserProfile> => {
    const profile: UserProfile = {
      id: uuidv4(), name, avatar,
      profileData: null, favorites: [],
      createdAt: new Date().toISOString(),
    }
    // Optimistic update — show immediately while Supabase persists
    setProfiles(prev => prev.some(x => x.id === profile.id) ? prev : [...prev, profile])
    await supabase!.from('profiles').insert({
      id: profile.id, group_id: groupId,
      name, avatar, profile_data: null, favorites: [],
    })
    return profile
  }, [groupId])

  const updateProfile = useCallback(async (id: string, updates: Partial<UserProfile>) => {
    const dbUpdates: Record<string, unknown> = {}
    if (updates.name   !== undefined) dbUpdates.name   = updates.name
    if (updates.avatar !== undefined) dbUpdates.avatar = updates.avatar
    setProfiles(prev => prev.map(p => p.id === id ? { ...p, ...updates } : p))
    await supabase!.from('profiles').update(dbUpdates).eq('id', id)
  }, [])

  const deleteProfile = useCallback(async (id: string) => {
    setProfiles(prev => prev.filter(p => p.id !== id))
    await supabase!.from('profiles').delete().eq('id', id)
  }, [])

  const toggleFavorite = useCallback(async (profileId: string, recipeId: string) => {
    let newFavorites: string[] = []
    setProfiles(prev => {
      const updated = prev.map(p => {
        if (p.id !== profileId) return p
        const favs = p.favorites.includes(recipeId)
          ? p.favorites.filter(id => id !== recipeId)
          : [...p.favorites, recipeId]
        newFavorites = favs
        return { ...p, favorites: favs }
      })
      return updated
    })
    await supabase!.from('profiles').update({ favorites: newFavorites }).eq('id', profileId)
  }, [])

  const saveProfileData = useCallback(async (profileId: string, data: ProfileData) => {
    setProfiles(prev => prev.map(p =>
      p.id === profileId ? { ...p, profileData: data } : p
    ))
    await supabase!.from('profiles').update({ profile_data: data }).eq('id', profileId)
  }, [])

  return { profiles, loading, addProfile, updateProfile, deleteProfile, toggleFavorite, saveProfileData }
}

// ── useGroupRecipes ──────────────────────────────────────────────────────────

/**
 * React hook: loads all recipes for a group from Supabase and keeps them
 * in sync via realtime.  Creator info is attached automatically on addRecipe.
 * Same return shape as useRecipes().
 */
export function useGroupRecipes(
  groupId: string,
  creatorId: string | null,
  creatorName: string,
  creatorAvatar: string | null,
) {
  const [recipes, setRecipes] = useState<Recipe[]>([])

  // Initial fetch + realtime subscription
  useEffect(() => {
    if (!supabase) return

    supabase
      .from('recipes')
      .select('*')
      .eq('group_id', groupId)
      .order('created_at', { ascending: false })
      .then(({ data }) => {
        setRecipes((data ?? []).map(dbToRecipe))
      })

    const channel = supabase
      .channel(`recipes:${groupId}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'recipes',
        filter: `group_id=eq.${groupId}`,
      }, (payload) => {
        if (payload.eventType === 'INSERT') {
          const r = dbToRecipe(payload.new as Record<string, unknown>)
          // Skip if already added optimistically
          setRecipes(prev => prev.some(x => x.id === r.id) ? prev : [r, ...prev])
        } else if (payload.eventType === 'UPDATE') {
          setRecipes(prev => prev.map(x =>
            x.id === (payload.new as Record<string, unknown>).id
              ? dbToRecipe(payload.new as Record<string, unknown>)
              : x
          ))
        } else if (payload.eventType === 'DELETE') {
          setRecipes(prev => prev.filter(x => x.id !== (payload.old as Record<string, unknown>).id))
        }
      })
      .subscribe()

    return () => { supabase!.removeChannel(channel) }
  }, [groupId])

  // ── Mutators ────────────────────────────────────────────────────────────────

  const addRecipe = useCallback(async (recipe: Omit<Recipe, 'id' | 'createdAt'>) => {
    const newRecipe: Recipe = {
      ...recipe,
      id: uuidv4(),
      createdAt: new Date().toISOString(),
      creatorId:     creatorId    ?? undefined,
      creatorName:   creatorName  || undefined,
      creatorAvatar: creatorAvatar,
    }
    // Optimistic update
    setRecipes(prev => [newRecipe, ...prev])
    await supabase!.from('recipes').insert({
      id:             newRecipe.id,
      group_id:       groupId,
      creator_id:     creatorId,
      creator_name:   creatorName,
      creator_avatar: creatorAvatar,
      name:           recipe.name,
      description:    recipe.description,
      image:          recipe.image,
      category:       recipe.category,
      servings:       recipe.servings,
      ingredients:    recipe.ingredients,
      total_calories: recipe.totalCalories,
      total_protein:  recipe.totalProtein,
      total_carbs:    recipe.totalCarbs,
      total_fat:      recipe.totalFat,
    })
    return newRecipe
  }, [groupId, creatorId, creatorName, creatorAvatar])

  const updateRecipe = useCallback(async (id: string, updates: Partial<Recipe>) => {
    setRecipes(prev => prev.map(r => r.id === id ? { ...r, ...updates } : r))
    const dbUpdates: Record<string, unknown> = {}
    if (updates.name           !== undefined) dbUpdates.name           = updates.name
    if (updates.description    !== undefined) dbUpdates.description    = updates.description
    if (updates.image          !== undefined) dbUpdates.image          = updates.image
    if (updates.category       !== undefined) dbUpdates.category       = updates.category
    if (updates.servings       !== undefined) dbUpdates.servings       = updates.servings
    if (updates.ingredients    !== undefined) dbUpdates.ingredients    = updates.ingredients
    if (updates.totalCalories  !== undefined) dbUpdates.total_calories = updates.totalCalories
    if (updates.totalProtein   !== undefined) dbUpdates.total_protein  = updates.totalProtein
    if (updates.totalCarbs     !== undefined) dbUpdates.total_carbs    = updates.totalCarbs
    if (updates.totalFat       !== undefined) dbUpdates.total_fat      = updates.totalFat
    await supabase!.from('recipes').update(dbUpdates).eq('id', id)
  }, [])

  const deleteRecipe = useCallback(async (id: string) => {
    setRecipes(prev => prev.filter(r => r.id !== id))
    await supabase!.from('recipes').delete().eq('id', id)
  }, [])

  return { recipes, addRecipe, updateRecipe, deleteRecipe }
}
