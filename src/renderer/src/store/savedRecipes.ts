/**
 * useSavedRecipes — save recommended recipes to a personal collection.
 *
 * Solo mode:   saves stored in localStorage (device-local)
 * Group mode:  saves stored in Supabase `saved_recipes` table so all group
 *              members can see who saved the same recipe.
 *
 * Multiple people saving the same recipe ID creates separate rows.
 * The hook deduplicates them into one Recipe object for display and builds
 * a `saversMap` (recipeId → list of savers) for the stacked-avatar UI.
 */
import { useState, useEffect } from 'react'
import { Recipe, UserProfile } from '../types'
import { supabase } from './supabase'

const LS_KEY = 'macromenu_saved_entries'

// ── Public types ──────────────────────────────────────────────────────────────

export interface Saver {
  id: string
  name: string
  avatar: string | null
}

export interface SavedStore {
  savedRecipes: Recipe[]
  saversMap: Map<string, Saver[]>
  isSaved: (recipeId: string) => boolean
  saveRecipe: (recipe: Recipe) => Promise<void>
  unsaveRecipe: (recipeId: string) => Promise<void>
}

// ── Internal row shape ────────────────────────────────────────────────────────

interface SaveEntry {
  id: string
  profileId: string
  profileName: string
  profileAvatar: string | null
  groupId?: string
  recipeId: string
  recipeData: Recipe
  savedAt: string
}

function rowToEntry(row: Record<string, unknown>): SaveEntry {
  return {
    id:            row.id as string,
    profileId:     row.profile_id as string,
    profileName:   row.profile_name as string,
    profileAvatar: row.profile_avatar as string | null,
    groupId:       row.group_id as string | undefined,
    recipeId:      row.recipe_id as string,
    recipeData:    row.recipe_data as Recipe,
    savedAt:       row.saved_at as string,
  }
}

// ── Hook ──────────────────────────────────────────────────────────────────────

export function useSavedRecipes(
  profile: UserProfile | null,
  groupId?: string,
): SavedStore {
  const [entries, setEntries] = useState<SaveEntry[]>([])

  const inGroup = Boolean(groupId && groupId !== 'solo' && supabase)

  useEffect(() => {
    if (!profile) return

    if (inGroup) {
      // Load from Supabase and subscribe to real-time changes
      supabase!
        .from('saved_recipes')
        .select('*')
        .eq('group_id', groupId)
        .then(({ data }) => { if (data) setEntries(data.map(rowToEntry)) })

      const channel = supabase!
        .channel(`saved_${groupId}`)
        .on('postgres_changes', {
          event: '*', schema: 'public', table: 'saved_recipes',
          filter: `group_id=eq.${groupId}`,
        }, () => {
          // Refetch on any change so all group members stay in sync
          supabase!
            .from('saved_recipes').select('*').eq('group_id', groupId)
            .then(({ data }) => { if (data) setEntries(data.map(rowToEntry)) })
        })
        .subscribe()

      return () => { supabase!.removeChannel(channel) }
    } else {
      // Load from localStorage (solo / offline)
      try {
        const raw = localStorage.getItem(LS_KEY)
        if (raw) setEntries(JSON.parse(raw))
      } catch { /* ignore corrupt cache */ }
    }
  }, [profile?.id, groupId])

  // ── Derived data ────────────────────────────────────────────────────────────

  // One Recipe per unique recipeId (the newest save's data wins)
  const savedRecipes: Recipe[] = (() => {
    const seen = new Set<string>()
    return entries
      .filter(e => { if (seen.has(e.recipeId)) return false; seen.add(e.recipeId); return true })
      .map(e => e.recipeData)
  })()

  // recipeId → list of everyone who saved it
  const saversMap = new Map<string, Saver[]>()
  for (const e of entries) {
    const list = saversMap.get(e.recipeId) ?? []
    if (!list.find(s => s.id === e.profileId)) {
      list.push({ id: e.profileId, name: e.profileName, avatar: e.profileAvatar })
    }
    saversMap.set(e.recipeId, list)
  }

  function isSaved(recipeId: string): boolean {
    return entries.some(e => e.profileId === profile?.id && e.recipeId === recipeId)
  }

  // ── Mutators ────────────────────────────────────────────────────────────────

  async function saveRecipe(recipe: Recipe) {
    if (!profile) return

    const entry: SaveEntry = {
      id:            crypto.randomUUID(),
      profileId:     profile.id,
      profileName:   profile.name,
      profileAvatar: profile.avatar,
      groupId:       inGroup ? groupId : undefined,
      recipeId:      recipe.id,
      recipeData:    recipe,
      savedAt:       new Date().toISOString(),
    }

    // Optimistic update
    setEntries(prev => [
      ...prev.filter(e => !(e.profileId === profile.id && e.recipeId === recipe.id)),
      entry,
    ])

    if (inGroup) {
      await supabase!.from('saved_recipes').upsert({
        id:            entry.id,
        profile_id:    entry.profileId,
        profile_name:  entry.profileName,
        profile_avatar: entry.profileAvatar,
        group_id:      entry.groupId,
        recipe_id:     entry.recipeId,
        recipe_data:   entry.recipeData,
        saved_at:      entry.savedAt,
      })
    } else {
      setEntries(prev => {
        const next = [
          ...prev.filter(e => !(e.profileId === profile.id && e.recipeId === recipe.id)),
          entry,
        ]
        localStorage.setItem(LS_KEY, JSON.stringify(next))
        return next
      })
    }
  }

  async function unsaveRecipe(recipeId: string) {
    if (!profile) return

    // Optimistic update
    setEntries(prev => prev.filter(e => !(e.profileId === profile.id && e.recipeId === recipeId)))

    if (inGroup) {
      await supabase!.from('saved_recipes')
        .delete()
        .eq('profile_id', profile.id)
        .eq('recipe_id', recipeId)
    } else {
      setEntries(prev => {
        const next = prev.filter(e => !(e.profileId === profile.id && e.recipeId === recipeId))
        localStorage.setItem(LS_KEY, JSON.stringify(next))
        return next
      })
    }
  }

  return { savedRecipes, saversMap, isSaved, saveRecipe, unsaveRecipe }
}
