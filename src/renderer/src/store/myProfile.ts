/**
 * useMyProfile — single profile per user.
 *
 * When authUserId is provided (Supabase Auth is configured and user is logged in):
 *   - Profile is loaded from the Supabase `user_profiles` table
 *   - localStorage is used as an offline cache so the app works without internet
 *   - All mutations (name, avatar, goals, favorites) sync to Supabase immediately
 *   - Logging in on a second device loads the same profile automatically
 *
 * When authUserId is null (Supabase not available):
 *   - Falls back to localStorage only (solo/offline mode)
 */
import { useState, useEffect } from 'react'
import { UserProfile, ProfileData } from '../types'
import { supabase } from './supabase'

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Returns the localStorage key for a given user (or the legacy key for offline). */
function cacheKey(authUserId: string | null) {
  return authUserId ? `macromenu_profile_${authUserId}` : 'macromenu_my_profile'
}

/** Load profile from localStorage, with a fallback to the old single-profile key. */
function loadCached(key: string): UserProfile | null {
  try {
    const raw = localStorage.getItem(key)
    if (raw) return JSON.parse(raw) as UserProfile

    // Legacy: migrate from the old format if this is a returning user
    const legacy = localStorage.getItem('macromenu_my_profile')
    if (legacy) {
      const p = JSON.parse(legacy) as UserProfile
      localStorage.setItem(key, legacy)   // copy under the new key
      return p
    }
  } catch { /* ignore parse errors */ }
  return null
}

/** Save profile to localStorage cache. */
function writeCache(key: string, p: UserProfile) {
  localStorage.setItem(key, JSON.stringify(p))
}

/** Convert a Supabase `user_profiles` row to a UserProfile object. */
function rowToProfile(id: string, row: Record<string, unknown>): UserProfile {
  return {
    id,
    name:        (row.name as string) || '',
    avatar:      (row.avatar as string | null) ?? null,
    profileData: (row.profile_data as ProfileData | null) ?? null,
    favorites:   (row.favorites as string[]) ?? [],
    createdAt:   (row.created_at as string) ?? new Date().toISOString(),
  }
}

// ── Hook ──────────────────────────────────────────────────────────────────────

export function useMyProfile(authUserId: string | null) {
  const key = cacheKey(authUserId)

  // Use cached profile for instant load, then update from Supabase
  const [profile,        setProfileState] = useState<UserProfile | null>(() => loadCached(key))
  const [profileLoading, setProfileLoading] = useState(Boolean(authUserId && supabase))

  // Fetch the authoritative profile from Supabase on login / device change
  useEffect(() => {
    if (!authUserId || !supabase) { setProfileLoading(false); return }

    supabase
      .from('user_profiles')
      .select('*')
      .eq('id', authUserId)
      .maybeSingle()
      .then(({ data }) => {
        if (data) {
          const p = rowToProfile(authUserId, data)
          writeCache(key, p)
          setProfileState(p)
        } else {
          // No row for this account yet. If this device already has a local
          // profile (e.g. an earlier sync attempt failed silently), push it
          // now instead of asking the user to set up their profile again.
          const cached = loadCached(key)
          if (cached) save(cached)
        }
        setProfileLoading(false)
      })
  }, [authUserId])

  // ── Internal save: updates state, cache, and Supabase atomically ──────────

  function save(p: UserProfile) {
    writeCache(key, p)
    setProfileState(p)

    if (authUserId && supabase) {
      supabase.from('user_profiles').upsert({
        id:           p.id,
        name:         p.name,
        avatar:       p.avatar,
        profile_data: p.profileData,
        favorites:    p.favorites,
        updated_at:   new Date().toISOString(),
      }).then(({ error }) => {
        if (error) console.error('Failed to sync profile to Supabase:', error.message)
      })
    }
  }

  // ── Public mutators ───────────────────────────────────────────────────────

  /** First-run: create the profile (called from SetupProfile screen). */
  function createProfile(name: string, avatar: string | null): UserProfile {
    const p: UserProfile = {
      id:          authUserId ?? crypto.randomUUID(),
      name,
      avatar,
      profileData: null,
      favorites:   [],
      createdAt:   new Date().toISOString(),
    }
    save(p)
    return p
  }

  /** Update display name and/or avatar photo. */
  function updateIdentity(name: string, avatar: string | null) {
    if (!profile) return
    save({ ...profile, name, avatar })
  }

  /** Save fitness goals from the Profile modal. */
  function saveProfileData(data: ProfileData) {
    if (!profile) return
    save({ ...profile, profileData: data })
  }

  /** Toggle a recipe in/out of this user's favorites list. */
  function toggleFavorite(recipeId: string) {
    if (!profile) return
    const favorites = profile.favorites.includes(recipeId)
      ? profile.favorites.filter(id => id !== recipeId)
      : [...profile.favorites, recipeId]
    save({ ...profile, favorites })
  }

  return { profile, profileLoading, createProfile, updateIdentity, saveProfileData, toggleFavorite }
}
