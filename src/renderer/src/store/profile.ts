import { useState, useEffect, useCallback } from 'react'
import { ProfileData } from '../types'

const STORAGE_KEY = 'macromenu_profile'

function loadFromStorage(): ProfileData | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

export function useProfile() {
  const [profile, setProfile] = useState<ProfileData | null>(() => loadFromStorage())

  useEffect(() => {
    if (profile === null) {
      localStorage.removeItem(STORAGE_KEY)
    } else {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(profile))
    }
  }, [profile])

  const saveProfile = useCallback((data: ProfileData) => setProfile(data), [])

  return { profile, saveProfile }
}
