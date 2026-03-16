/**
 * myProfile — single profile per device.
 *
 * Each device has exactly one identity stored in localStorage under
 * 'macromenu_my_profile'. This profile is used in both solo and group mode.
 *
 * Migration: if the old multi-profile array exists, the first entry is
 * automatically promoted so existing users don't lose their data.
 */
import { useState } from 'react'
import { v4 as uuidv4 } from 'uuid'
import { UserProfile, ProfileData } from '../types'

const LS_KEY = 'macromenu_my_profile'

/** Read and auto-migrate from the old multi-profile format if needed. */
function loadProfile(): UserProfile | null {
  try {
    const raw = localStorage.getItem(LS_KEY)
    if (raw) return JSON.parse(raw) as UserProfile

    // ── Migration from old format ────────────────────────────────────────────
    const oldRaw = localStorage.getItem('macromenu_profiles')
    if (oldRaw) {
      const profiles = JSON.parse(oldRaw) as UserProfile[]
      if (profiles.length > 0) {
        const migrated = profiles[0]
        localStorage.setItem(LS_KEY, JSON.stringify(migrated))
        return migrated
      }
    }
  } catch { /* ignore */ }
  return null
}

function persist(p: UserProfile) {
  localStorage.setItem(LS_KEY, JSON.stringify(p))
}

export function useMyProfile() {
  const [profile, setProfile] = useState<UserProfile | null>(loadProfile)

  /** First-run: create the profile (called from SetupProfile). */
  function createProfile(name: string, avatar: string | null): UserProfile {
    const p: UserProfile = {
      id: uuidv4(),
      name,
      avatar,
      profileData: null,
      favorites: [],
      createdAt: new Date().toISOString(),
    }
    persist(p)
    setProfile(p)
    return p
  }

  /** Update name and/or avatar. */
  function updateIdentity(name: string, avatar: string | null) {
    setProfile(prev => {
      if (!prev) return prev
      const updated = { ...prev, name, avatar }
      persist(updated)
      return updated
    })
  }

  /** Save fitness goals from the Profile modal. */
  function saveProfileData(data: ProfileData) {
    setProfile(prev => {
      if (!prev) return prev
      const updated = { ...prev, profileData: data }
      persist(updated)
      return updated
    })
  }

  /** Toggle a recipe in/out of favorites. */
  function toggleFavorite(recipeId: string) {
    setProfile(prev => {
      if (!prev) return prev
      const favorites = prev.favorites.includes(recipeId)
        ? prev.favorites.filter(id => id !== recipeId)
        : [...prev.favorites, recipeId]
      const updated = { ...prev, favorites }
      persist(updated)
      return updated
    })
  }

  return { profile, createProfile, updateIdentity, saveProfileData, toggleFavorite }
}
