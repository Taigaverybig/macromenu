/**
 * useUserProfiles — User profiles storage hook
 *
 * Each profile has a name, optional avatar, fitness goals, and favourite recipes.
 * All profiles on the same device share the same recipe list.
 *
 * Storage strategy:
 *   - Electron desktop  → Express API  → electron-store (AppData folder)
 *   - Browser / tablet  → localStorage (stays on that device)
 */
import { useState, useEffect, useCallback } from 'react'
import { UserProfile, ProfileData } from '../types'
import { v4 as uuidv4 } from 'uuid'

const IS_ELECTRON = /Electron/.test(navigator.userAgent)
const API = import.meta.env.DEV ? 'http://localhost:3030' : ''
const LS_KEY = 'macromenu_profiles' // localStorage key used in browser mode

async function fetchProfiles(): Promise<UserProfile[]> {
  if (!IS_ELECTRON) {
    try { return JSON.parse(localStorage.getItem(LS_KEY) || '[]') } catch { return [] }
  }
  try {
    const res = await fetch(`${API}/api/profiles`)
    return res.ok ? res.json() : []
  } catch {
    return []
  }
}

async function persistProfiles(profiles: UserProfile[]) {
  if (!IS_ELECTRON) {
    localStorage.setItem(LS_KEY, JSON.stringify(profiles))
    return
  }
  try {
    await fetch(`${API}/api/profiles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(profiles),
    })
  } catch {}
}

export function useUserProfiles() {
  const [profiles, setProfiles] = useState<UserProfile[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetchProfiles().then(p => {
      setProfiles(p)
      setLoading(false)
    })
  }, [])

  const addProfile = useCallback((name: string, avatar: string | null): UserProfile => {
    const profile: UserProfile = {
      id: uuidv4(),
      name,
      avatar,
      profileData: null,
      favorites: [],
      createdAt: new Date().toISOString(),
      accountType: 'normal',
      coachCode: null,
    }
    setProfiles(prev => {
      const updated = [...prev, profile]
      persistProfiles(updated)
      return updated
    })
    return profile
  }, [])

  const updateProfile = useCallback((id: string, updates: Partial<UserProfile>) => {
    setProfiles(prev => {
      const updated = prev.map(p => p.id === id ? { ...p, ...updates } : p)
      persistProfiles(updated)
      return updated
    })
  }, [])

  const deleteProfile = useCallback((id: string) => {
    setProfiles(prev => {
      const updated = prev.filter(p => p.id !== id)
      persistProfiles(updated)
      return updated
    })
  }, [])

  const toggleFavorite = useCallback((profileId: string, recipeId: string) => {
    setProfiles(prev => {
      const updated = prev.map(p => {
        if (p.id !== profileId) return p
        const favs = p.favorites.includes(recipeId)
          ? p.favorites.filter(id => id !== recipeId)
          : [...p.favorites, recipeId]
        return { ...p, favorites: favs }
      })
      persistProfiles(updated)
      return updated
    })
  }, [])

  const saveProfileData = useCallback((profileId: string, data: ProfileData) => {
    setProfiles(prev => {
      const updated = prev.map(p =>
        p.id === profileId ? { ...p, profileData: data } : p
      )
      persistProfiles(updated)
      return updated
    })
  }, [])

  return { profiles, loading, addProfile, updateProfile, deleteProfile, toggleFavorite, saveProfileData }
}
