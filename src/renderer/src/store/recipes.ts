/**
 * useRecipes — Recipe storage hook
 *
 * Handles loading, saving, adding, editing and deleting recipes.
 * Storage strategy:
 *   - Electron desktop  → Express API  → electron-store (AppData folder)
 *   - Browser / tablet  → localStorage (stays on that device)
 */
import { useState, useEffect, useCallback } from 'react'
import { Recipe } from '../types'
import { v4 as uuidv4 } from 'uuid'

const IS_ELECTRON = /Electron/.test(navigator.userAgent)
const API = import.meta.env.DEV ? 'http://localhost:3030' : ''
const LS_KEY = 'macromenu_recipes' // localStorage key used in browser mode

async function fetchRecipes(): Promise<Recipe[]> {
  if (!IS_ELECTRON) {
    try { return JSON.parse(localStorage.getItem(LS_KEY) || '[]') } catch { return [] }
  }
  try {
    const res = await fetch(`${API}/api/recipes`)
    return res.ok ? res.json() : []
  } catch {
    return []
  }
}

async function persistRecipes(recipes: Recipe[]) {
  if (!IS_ELECTRON) {
    localStorage.setItem(LS_KEY, JSON.stringify(recipes))
    return
  }
  try {
    await fetch(`${API}/api/recipes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(recipes),
    })
  } catch {}
}

export function useRecipes() {
  const [recipes, setRecipes] = useState<Recipe[]>([])

  useEffect(() => {
    fetchRecipes().then(setRecipes)
  }, [])

  useEffect(() => {
    if (recipes.length > 0) persistRecipes(recipes)
  }, [recipes])

  const addRecipe = useCallback((recipe: Omit<Recipe, 'id' | 'createdAt'>) => {
    const newRecipe: Recipe = {
      ...recipe,
      id: uuidv4(),
      createdAt: new Date().toISOString(),
    }
    setRecipes(prev => {
      const updated = [newRecipe, ...prev]
      persistRecipes(updated)
      return updated
    })
    return newRecipe
  }, [])

  const updateRecipe = useCallback((id: string, updates: Partial<Recipe>) => {
    setRecipes(prev => {
      const updated = prev.map(r => r.id === id ? { ...r, ...updates } : r)
      persistRecipes(updated)
      return updated
    })
  }, [])

  const deleteRecipe = useCallback((id: string) => {
    setRecipes(prev => {
      const updated = prev.filter(r => r.id !== id)
      persistRecipes(updated)
      return updated
    })
  }, [])

  return { recipes, addRecipe, updateRecipe, deleteRecipe }
}
