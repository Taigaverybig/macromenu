import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react'
import { Recipe, Category, ProfileData, UserProfile } from './types'
import { useRecipes } from './store/recipes'
import { useUserProfiles } from './store/userProfiles'
import { useGroupRecipes, useGroupProfiles, joinGroup, createGroup } from './store/groupStore'
import MenuCard from './components/MenuCard'
import RecipeDetail from './components/RecipeDetail'
import RecipeForm from './components/RecipeForm'
import TrayBar from './components/TrayBar'
import ProfileSelect from './components/ProfileSelect'
import GroupSelect from './components/GroupSelect'
import Profile from './components/Profile'
import GroupMembers from './components/GroupMembers'
import {
  Plus, Search, UtensilsCrossed, Heart, Download,
  X, RefreshCw, DatabaseBackup, Users,
} from 'lucide-react'
import styles from './App.module.css'

// Detect whether we're running inside the Electron desktop app
const IS_ELECTRON = /Electron/.test(navigator.userAgent)

const CATEGORIES: Category[] = ['All', 'Breakfast', 'Lunch', 'Dinner', 'Snack', 'Dessert', 'Drink']

type MacroFilter = 'All' | 'Protein' | 'Carbs' | 'Fat'
const MACRO_FILTERS: MacroFilter[] = ['All', 'Protein', 'Carbs', 'Fat']

function dominantMacro(r: Recipe): MacroFilter {
  const p = r.totalProtein * 4
  const c = r.totalCarbs * 4
  const f = r.totalFat * 9
  if (p >= c && p >= f) return 'Protein'
  if (c >= f) return 'Carbs'
  return 'Fat'
}

// ─────────────────────────────────────────────────────────────────────────────
// Root — manages group mode selection and the PWA install prompt.
// The install prompt is captured here (at the very top of the React tree)
// because Chrome fires `beforeinstallprompt` on first page load, before any
// profile or group is selected.
// ─────────────────────────────────────────────────────────────────────────────

export default function App() {
  // "solo"  → single-device localStorage mode (default on first visit)
  // <uuid>  → group mode via Supabase
  // GroupSelect is no longer shown on startup — users join via the Profile modal
  const [groupId, setGroupId] = useState<string>(() =>
    localStorage.getItem('macromenu_group_id') ?? 'solo'
  )

  // ── PWA install prompt ───────────────────────────────────────────────────
  const installPrompt = useRef<any>(null)
  const [showInstallBanner, setShowInstallBanner] = useState(false)

  useEffect(() => {
    if (IS_ELECTRON) return
    const handler = (e: Event) => {
      e.preventDefault()
      installPrompt.current = e
      setShowInstallBanner(true)
    }
    window.addEventListener('beforeinstallprompt', handler)
    return () => window.removeEventListener('beforeinstallprompt', handler)
  }, [])

  async function handleInstall() {
    if (!installPrompt.current) return
    installPrompt.current.prompt()
    const { outcome } = await installPrompt.current.userChoice
    installPrompt.current = null
    setShowInstallBanner(false)
    if (outcome === 'accepted') window.location.reload()
  }

  const installBanner = showInstallBanner && (
    <div className={styles.installBanner}>
      <div className={styles.installBannerLeft}>
        <div className={styles.installBannerIcon}><UtensilsCrossed size={18} /></div>
        <div>
          <div className={styles.installBannerTitle}>Install MacroMenu</div>
          <div className={styles.installBannerSub}>Add to your home screen for the best experience</div>
        </div>
      </div>
      <div className={styles.installBannerActions}>
        <button className={styles.installBtn} onClick={handleInstall}>
          <Download size={15} /> Install
        </button>
        <button className={styles.installDismiss} onClick={() => setShowInstallBanner(false)}>
          <X size={16} />
        </button>
      </div>
    </div>
  )

  // ── Group selection handlers ─────────────────────────────────────────────
  function handleGroupSelect(idOrSolo: string, code?: string) {
    localStorage.setItem('macromenu_group_id', idOrSolo)
    if (code) localStorage.setItem('macromenu_group_code', code)
    else      localStorage.removeItem('macromenu_group_code')
    setGroupId(idOrSolo)
  }

  function handleLeaveGroup() {
    localStorage.setItem('macromenu_group_id', 'solo')
    localStorage.removeItem('macromenu_group_code')
    setGroupId('solo')
  }

  async function handleJoinGroup(code: string): Promise<string | null> {
    const group = await joinGroup(code)
    if (!group) return 'Group not found. Check the code and try again.'
    handleGroupSelect(group.id, group.code)
    setTimeout(() => window.location.reload(), 800)
    return null
  }

  async function handleCreateGroup(name: string): Promise<{ code: string } | null> {
    const group = await createGroup(name)
    if (!group) return null
    handleGroupSelect(group.id, group.code)
    setTimeout(() => window.location.reload(), 1200)
    return { code: group.code }
  }

  // ── Routing ──────────────────────────────────────────────────────────────
  if (groupId === 'solo') {
    return (
      <SoloApp
        installBanner={installBanner}
        onSwitchGroup={handleLeaveGroup}
        onJoinGroup={handleJoinGroup}
        onCreateGroup={handleCreateGroup}
      />
    )
  }

  return (
    <GroupApp
      groupId={groupId}
      installBanner={installBanner}
      onSwitchGroup={handleLeaveGroup}
      onJoinGroup={handleJoinGroup}
      onCreateGroup={handleCreateGroup}
    />
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// SoloApp — single-device mode, uses localStorage via the existing hooks.
// ─────────────────────────────────────────────────────────────────────────────

interface SoloAppProps {
  installBanner: React.ReactNode
  onSwitchGroup: () => void
  onJoinGroup: (code: string) => Promise<string | null>
  onCreateGroup: (name: string) => Promise<{ code: string } | null>
}

function SoloApp({ installBanner, onSwitchGroup, onJoinGroup, onCreateGroup }: SoloAppProps) {
  const profileStore = useUserProfiles()
  const recipeStore  = useRecipes()
  const [activeProfileId, setActiveProfileId] = useState<string | null>(null)
  const activeProfile = profileStore.profiles.find(p => p.id === activeProfileId) ?? null

  if (!profileStore.loading && activeProfileId === null) {
    return (
      <>
        {installBanner}
        <ProfileSelect
          profiles={profileStore.profiles}
          onSelect={setActiveProfileId}
          onAdd={(name, avatar) => {
            const p = profileStore.addProfile(name, avatar)
            setActiveProfileId(p.id)
          }}
          onDelete={profileStore.deleteProfile}
          onEditName={(id, val) => {
            if (val.startsWith('data:')) profileStore.updateProfile(id, { avatar: val })
            else profileStore.updateProfile(id, { name: val })
          }}
        />
      </>
    )
  }

  return (
    <MainApp
      {...recipeStore}
      activeProfile={activeProfile}
      installBanner={installBanner}
      onJoinGroup={onJoinGroup}
      onCreateGroup={onCreateGroup}
      allProfiles={profileStore.profiles}
      activeProfileId={activeProfileId}
      onSaveProfileData={(data) =>
        activeProfileId && profileStore.saveProfileData(activeProfileId, data)
      }
      onToggleFavorite={(recipeId) =>
        activeProfileId && profileStore.toggleFavorite(activeProfileId, recipeId)
      }
      favorites={activeProfile?.favorites ?? []}
    />
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// GroupApp — Supabase-backed, shared across all group members.
// ─────────────────────────────────────────────────────────────────────────────

interface GroupAppProps {
  groupId: string
  installBanner: React.ReactNode
  onSwitchGroup: () => void
  onJoinGroup: (code: string) => Promise<string | null>
  onCreateGroup: (name: string) => Promise<{ code: string } | null>
}

function GroupApp({ groupId, installBanner, onSwitchGroup, onJoinGroup, onCreateGroup }: GroupAppProps) {
  const profileStore = useGroupProfiles(groupId)
  const [activeProfileId, setActiveProfileId] = useState<string | null>(null)
  const activeProfile = profileStore.profiles.find(p => p.id === activeProfileId) ?? null

  // Pass the active profile's info to the recipe store so new recipes are stamped
  const recipeStore = useGroupRecipes(
    groupId,
    activeProfileId,
    activeProfile?.name ?? '',
    activeProfile?.avatar ?? null,
  )

  // Retrieve the group code from localStorage so we can show it in the header
  // (stored when the group was created / joined)
  const groupCode = localStorage.getItem('macromenu_group_code') ?? ''

  if (!profileStore.loading && activeProfileId === null) {
    return (
      <>
        {installBanner}
        <ProfileSelect
          profiles={profileStore.profiles}
          onSelect={setActiveProfileId}
          onAdd={async (name, avatar) => {
            const p = await profileStore.addProfile(name, avatar)
            setActiveProfileId(p.id)
          }}
          onDelete={profileStore.deleteProfile}
          onEditName={(id, val) => {
            if (val.startsWith('data:')) profileStore.updateProfile(id, { avatar: val })
            else profileStore.updateProfile(id, { name: val })
          }}
        />
      </>
    )
  }

  return (
    <MainApp
      {...recipeStore}
      activeProfile={activeProfile}
      installBanner={installBanner}
      onJoinGroup={onJoinGroup}
      onCreateGroup={onCreateGroup}
      allProfiles={profileStore.profiles}
      activeProfileId={activeProfileId}
      onSaveProfileData={(data) =>
        activeProfileId && profileStore.saveProfileData(activeProfileId, data)
      }
      onToggleFavorite={(recipeId) =>
        activeProfileId && profileStore.toggleFavorite(activeProfileId, recipeId)
      }
      favorites={activeProfile?.favorites ?? []}
      groupCode={groupCode}
    />
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// MainApp — the actual recipe browser UI.
// Receives all data/mutators as props so it works with both solo and group modes.
// ─────────────────────────────────────────────────────────────────────────────

interface MainAppProps {
  recipes: Recipe[]
  addRecipe: (data: Omit<Recipe, 'id' | 'createdAt'>) => void
  updateRecipe: (id: string, updates: Partial<Recipe>) => void
  deleteRecipe: (id: string) => void
  activeProfile: UserProfile | null
  installBanner: React.ReactNode
  onJoinGroup: (code: string) => Promise<string | null>
  onCreateGroup: (name: string) => Promise<{ code: string } | null>
  onSaveProfileData: (data: ProfileData) => void
  onToggleFavorite: (recipeId: string) => void
  favorites: string[]
  allProfiles: UserProfile[]       // all members in the group (or just this user in solo)
  activeProfileId: string | null   // used to mark "You" in the members modal
  groupCode?: string               // shown in header when in group mode
}

function MainApp({
  recipes, addRecipe, updateRecipe, deleteRecipe,
  activeProfile, installBanner,
  onJoinGroup, onCreateGroup, onSaveProfileData, onToggleFavorite,
  favorites, allProfiles, activeProfileId, groupCode,
}: MainAppProps) {
  const [search,            setSearch]            = useState('')
  const [activeCategory,    setActiveCategory]    = useState<Category>('All')
  const [macroFilters,      setMacroFilters]      = useState<Set<MacroFilter>>(new Set())
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false)
  const [showProfile,       setShowProfile]       = useState(false)
  const [showMembers,       setShowMembers]       = useState(false)
  const [viewRecipe,        setViewRecipe]        = useState<Recipe | null>(null)
  const [editRecipe,        setEditRecipe]        = useState<Recipe | null | undefined>(undefined)
  const [tray,              setTray]              = useState<Record<string, number>>({})

  // ── SW update banner ─────────────────────────────────────────────────────
  const [updateAvailable, setUpdateAvailable] = useState(false)
  const [checking,        setChecking]        = useState(false)

  useEffect(() => {
    const handler = () => setUpdateAvailable(true)
    window.addEventListener('sw-update-available', handler)
    return () => window.removeEventListener('sw-update-available', handler)
  }, [])

  function handleUpdate() {
    navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload(), { once: true })
    navigator.serviceWorker.ready.then(reg => { reg.waiting?.postMessage({ type: 'SKIP_WAITING' }) })
  }

  async function handleCheckUpdate() {
    if (!('serviceWorker' in navigator)) return
    setChecking(true)
    try {
      const reg = await navigator.serviceWorker.ready
      await reg.update()
      setTimeout(() => {
        setChecking(false)
        if (!updateAvailable) alert('✓ You are on the latest version.')
      }, 3000)
    } catch { setChecking(false) }
  }

  // ── Filtering ────────────────────────────────────────────────────────────
  const filtered = useMemo(() =>
    recipes.filter(r => {
      const matchCat    = activeCategory === 'All' || r.category === activeCategory
      const matchSearch = !search || r.name.toLowerCase().includes(search.toLowerCase()) || r.description.toLowerCase().includes(search.toLowerCase())
      const matchMacro  = macroFilters.size === 0 || macroFilters.has(dominantMacro(r))
      const matchFav    = !showFavoritesOnly || favorites.includes(r.id)
      return matchCat && matchSearch && matchMacro && matchFav
    }),
    [recipes, activeCategory, search, macroFilters, showFavoritesOnly, favorites]
  )

  // ── Tray ─────────────────────────────────────────────────────────────────
  const trayItems = useMemo(() =>
    recipes.filter(r => tray[r.id] > 0).map(r => ({ recipe: r, quantity: tray[r.id] })),
    [recipes, tray]
  )

  const addToTray = useCallback((recipe: Recipe) => {
    setTray(prev => ({ ...prev, [recipe.id]: (prev[recipe.id] ?? 0) + 1 }))
  }, [])

  const removeOneFromTray = useCallback((id: string) => {
    setTray(prev => {
      const next = { ...prev, [id]: (prev[id] ?? 1) - 1 }
      if (next[id] <= 0) delete next[id]
      return next
    })
  }, [])

  const removeFromTray = useCallback((id: string) => {
    setTray(prev => { const next = { ...prev }; delete next[id]; return next })
  }, [])

  const clearTray = useCallback(() => setTray({}), [])

  // ── Save / delete handlers ────────────────────────────────────────────────
  function handleSave(data: Omit<Recipe, 'id' | 'createdAt'>) {
    if (editRecipe) updateRecipe(editRecipe.id, data)
    else addRecipe(data)
    setEditRecipe(undefined)
  }

  function handleDelete(id: string) {
    if (confirm('Delete this recipe?')) {
      deleteRecipe(id)
      removeFromTray(id)
    }
  }

  // ── Backup / restore (solo mode only; in group mode use Supabase) ─────────
  function handleExport() {
    const backup = {
      version: 1,
      exportedAt: new Date().toISOString(),
      recipes:  JSON.parse(localStorage.getItem('macromenu_recipes')  || '[]'),
      profiles: JSON.parse(localStorage.getItem('macromenu_profiles') || '[]'),
    }
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
    const url  = URL.createObjectURL(blob)
    const a    = document.createElement('a')
    a.href = url; a.download = 'macromenu-backup.json'; a.click()
    URL.revokeObjectURL(url)
  }

  function handleImport() {
    const input = document.createElement('input')
    input.type = 'file'; input.accept = '.json'
    input.onchange = () => {
      const file = input.files?.[0]
      if (!file) return
      const reader = new FileReader()
      reader.onload = e => {
        try {
          const backup = JSON.parse(e.target?.result as string)
          if (!backup.recipes || !backup.profiles) { alert('Invalid backup file.'); return }
          if (!confirm(`Restore ${backup.recipes.length} recipes and ${backup.profiles.length} profiles? This will overwrite current data.`)) return
          localStorage.setItem('macromenu_recipes',  JSON.stringify(backup.recipes))
          localStorage.setItem('macromenu_profiles', JSON.stringify(backup.profiles))
          window.location.reload()
        } catch { alert('Could not read the backup file.') }
      }
      reader.readAsText(file)
    }
    input.click()
  }

  const isSolo = !groupCode

  return (
    <div className={styles.root}>
      {IS_ELECTRON && <div className={styles.dragRegion} style={{ WebkitAppRegion: 'drag' } as React.CSSProperties} />}

      {/* Update banner */}
      {updateAvailable && (
        <div className={styles.updateBanner}>
          <span>⚡ A new version is available</span>
          <button className={styles.updateBtn} onClick={handleUpdate}>
            <RefreshCw size={14} /> Update now
          </button>
        </div>
      )}

      {installBanner}

      <header className={styles.header}>
        <div className={styles.headerTop}>
          <div className={styles.logo}>
            <div className={styles.logoIcon}>
              <UtensilsCrossed size={20} className="text-white" />
            </div>
            <h1 className={styles.logoTitle}>MacroMenu</h1>
            {/* Group code badge — visible to all group members for easy sharing */}
            {groupCode && (
              <span
                className={styles.groupBadge}
                title="Your group code — share this with friends"
                onClick={() => navigator.clipboard.writeText(groupCode)}
              >
                {groupCode}
              </span>
            )}
          </div>

          <div className={styles.headerActions}>
            <button onClick={() => setEditRecipe(null)} className={styles.addBtn}>
              <Plus size={18} />
              Add Recipe
            </button>

            {/* Profile avatar */}
            <button
              onClick={() => setShowProfile(true)}
              className={styles.profileAvatarBtn}
              title={activeProfile?.name ?? 'Profile'}
            >
              {activeProfile?.avatar
                ? <img src={activeProfile.avatar} alt={activeProfile.name} className={styles.profileAvatarImg} />
                : <span className={styles.profileAvatarInitial}>{activeProfile?.name?.[0]?.toUpperCase() ?? '?'}</span>
              }
            </button>

            {/* Backup / update buttons (web only, solo mode only) */}
            {!IS_ELECTRON && isSolo && (
              <>
                <button onClick={handleExport} className={styles.backupBtn} title="Save backup">
                  <Download size={15} />
                </button>
                <button onClick={handleImport} className={styles.backupBtn} title="Restore from backup">
                  <DatabaseBackup size={15} />
                </button>
                <button
                  onClick={handleCheckUpdate}
                  className={styles.backupBtn}
                  title="Check for app update"
                  disabled={checking}
                  style={checking ? { opacity: 0.5 } : undefined}
                >
                  <RefreshCw size={15} className={checking ? styles.spinning : undefined} />
                </button>
              </>
            )}

            {/* View group members (only in group mode) */}
            {groupCode && (
              <button
                onClick={() => setShowMembers(true)}
                className={styles.backupBtn}
                title="View group members"
              >
                <Users size={15} />
              </button>
            )}
          </div>
        </div>

        {/* Search */}
        <div className={styles.searchWrap}>
          <Search size={16} className={styles.searchIcon} />
          <input
            className={styles.searchInput}
            placeholder="Search recipes…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>

        {/* Category tabs + macro filters */}
        <div className={styles.filterRow}>
          <div className={styles.categoryTabs}>
            {CATEGORIES.map(cat => (
              <button
                key={cat}
                onClick={() => setActiveCategory(cat)}
                className={activeCategory === cat ? styles.catBtnActive : styles.catBtn}
              >
                {cat}
              </button>
            ))}
          </div>
          <div className={styles.macroFilters}>
            <button
              onClick={() => setShowFavoritesOnly(v => !v)}
              className={[styles.macroFilterBtn, showFavoritesOnly ? styles.macroFilterFav : ''].filter(Boolean).join(' ')}
              title="Favorites"
            >
              <Heart size={13} style={{ display: 'inline', marginRight: 4, verticalAlign: 'middle' }} />
              Favorites
            </button>
            {MACRO_FILTERS.filter(m => m !== 'All').map(m => {
              const active = macroFilters.has(m)
              return (
                <button
                  key={m}
                  onClick={() => setMacroFilters(prev => {
                    const next = new Set(prev)
                    next.has(m) ? next.delete(m) : next.add(m)
                    return next
                  })}
                  className={[
                    styles.macroFilterBtn,
                    active && m === 'Protein' ? styles.macroFilterProtein : '',
                    active && m === 'Carbs'   ? styles.macroFilterCarbs   : '',
                    active && m === 'Fat'     ? styles.macroFilterFat     : '',
                  ].filter(Boolean).join(' ')}
                >
                  High {m}
                </button>
              )
            })}
          </div>
        </div>
      </header>

      <main className={styles.main}>
        {filtered.length === 0 ? (
          <div className={styles.empty}>
            <span className="text-7xl mb-4">🍽️</span>
            <h2 className={styles.emptyTitle}>
              {recipes.length === 0 ? 'No recipes yet' : 'No results'}
            </h2>
            <p className={styles.emptyText}>
              {recipes.length === 0
                ? 'Add your first recipe to get started'
                : 'Try a different search or category'}
            </p>
            {recipes.length === 0 && (
              <button onClick={() => setEditRecipe(null)} className={styles.emptyAddBtn}>
                <Plus size={18} />
                Add your first recipe
              </button>
            )}
          </div>
        ) : (
          <div className="card-grid">
            {filtered.map(recipe => (
              <MenuCard
                key={recipe.id}
                recipe={recipe}
                onView={setViewRecipe}
                onEdit={r => setEditRecipe(r)}
                onDelete={handleDelete}
                onAdd={addToTray}
                onRemoveOne={removeOneFromTray}
                trayCount={tray[recipe.id] ?? 0}
                isFavorite={favorites.includes(recipe.id)}
                onToggleFavorite={() => onToggleFavorite(recipe.id)}
              />
            ))}
          </div>
        )}
      </main>

      <TrayBar items={trayItems} onRemove={removeFromTray} onClear={clearTray} />

      {viewRecipe && (
        <RecipeDetail
          recipe={viewRecipe}
          onClose={() => setViewRecipe(null)}
          onEdit={r => { setViewRecipe(null); setEditRecipe(r) }}
        />
      )}

      {showProfile && activeProfile && (
        <Profile
          initial={activeProfile.profileData}
          onSave={onSaveProfileData}
          onClose={() => setShowProfile(false)}
          currentGroupCode={groupCode}
          onJoinGroup={onJoinGroup}
          onCreateGroup={onCreateGroup}
        />
      )}

      {showMembers && (
        <GroupMembers
          profiles={allProfiles}
          activeProfileId={activeProfileId}
          onClose={() => setShowMembers(false)}
        />
      )}

      {editRecipe !== undefined && (
        <RecipeForm
          initial={editRecipe}
          onSave={handleSave}
          onClose={() => setEditRecipe(undefined)}
        />
      )}
    </div>
  )
}
