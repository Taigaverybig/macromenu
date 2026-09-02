/**
 * groupStore — Supabase-backed group recipe sync.
 *
 * Used only in group mode (when macromenu_group_id is a real UUID in localStorage).
 * In solo mode the regular recipes.ts store is used instead.
 *
 * Group membership, roles, and join requests live in `store/groupAdmin.ts` —
 * see `supabase/groups_v2.sql` for the full schema those depend on. This file
 * only owns the shared recipe list, which didn't change with that upgrade.
 */
import { useState, useEffect, useCallback } from 'react'
import { v4 as uuidv4 } from 'uuid'
import { supabase } from './supabase'
import { Recipe } from '../types'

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
    videoUrl:       (row.video_url as string | null) ?? null,
    totalTimeMinutes: (row.total_time_minutes as number | null) ?? null,
  }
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
      video_url:      recipe.videoUrl ?? null,
      total_time_minutes: recipe.totalTimeMinutes ?? null,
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
    if (updates.videoUrl       !== undefined) dbUpdates.video_url      = updates.videoUrl
    if (updates.totalTimeMinutes !== undefined) dbUpdates.total_time_minutes = updates.totalTimeMinutes
    await supabase!.from('recipes').update(dbUpdates).eq('id', id)
  }, [])

  const deleteRecipe = useCallback(async (id: string) => {
    setRecipes(prev => prev.filter(r => r.id !== id))
    await supabase!.from('recipes').delete().eq('id', id)
  }, [])

  return { recipes, addRecipe, updateRecipe, deleteRecipe }
}
