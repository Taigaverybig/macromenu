import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react'
import { Recipe, Category, ProfileData, UserProfile } from './types'
import { useRecipes } from './store/recipes'
import { useMyProfile } from './store/myProfile'
import { useRecommendedRecipes } from './store/recommendedRecipes'
import { useSavedRecipes, SavedStore } from './store/savedRecipes'
import { useGroupRecipes } from './store/groupStore'
import { useGroupMembership } from './store/groupAdmin'
import { useCoachLink, useCoachClients, useCoachRecipes } from './store/coachStore'
import { supabase } from './store/supabase'
import MenuCard from './components/MenuCard'
import RecipeDetail from './components/RecipeDetail'
import RecipeForm from './components/RecipeForm'
import TrayBar from './components/TrayBar'
import SetupProfile from './components/SetupProfile'
import AuthScreen from './components/AuthScreen'
import Profile from './components/Profile'
import GroupPage from './components/GroupPage'
import Settings from './components/Settings'
import DailyLogView from './components/DailyLogView'
import CoachDashboard from './components/CoachDashboard'
import SendToClientModal from './components/SendToClientModal'
import {
  Plus, Search, UtensilsCrossed, Heart, X, Settings as SettingsIcon, SlidersHorizontal, Sparkles, Bookmark, Users,
  Download, RefreshCw, ClipboardList, Dumbbell,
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
  // ── Auth (Supabase) ───────────────────────────────────────────────────────
  // authUserId is the Supabase Auth user ID — stable across devices.
  // null means not logged in (or Supabase is not configured).
  const [authUserId,   setAuthUserId]   = useState<string | null>(null)
  const [authLoading,  setAuthLoading]  = useState(Boolean(supabase))

  useEffect(() => {
    if (!supabase) return

    // Restore existing session from localStorage (works offline after first login)
    supabase.auth.getSession().then(({ data: { session } }) => {
      setAuthUserId(session?.user?.id ?? null)
      setAuthLoading(false)
    })

    // Keep auth state in sync (login / logout events)
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setAuthUserId(session?.user?.id ?? null)
    })

    return () => subscription.unsubscribe()
  }, [])

  async function handleSignOut() {
    await supabase?.auth.signOut()
    setAuthUserId(null)
  }

  // ── Group mode ────────────────────────────────────────────────────────────
  // "solo"  → single-device localStorage mode (default on first visit)
  // <uuid>  → group mode via Supabase
  // GroupSelect is no longer shown on startup — users join via the Profile modal
  const [groupId, setGroupId] = useState<string>(() =>
    localStorage.getItem('macromenu_group_id') ?? 'solo'
  )

  // Shared across Solo/Group apps so the "Groups" header button and its
  // pending-request badge work the same whether or not you're in a group yet.
  const groupMembership = useGroupMembership(groupId, authUserId)

  // Lifted out of MainApp (rather than local state there) because creating or
  // entering a group changes `groupId`, which swaps SoloApp for GroupApp — a
  // full remount that would otherwise silently close this modal right when
  // the user most wants to see the group they just joined/created.
  const [showGroupPage, setShowGroupPage] = useState(false)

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

  // ── Auth gate ─────────────────────────────────────────────────────────────
  // Show a loading splash while we check for an existing session
  if (authLoading) {
    return (
      <div className={styles.splash}>
        <div className={styles.splashIcon}><UtensilsCrossed size={32} /></div>
      </div>
    )
  }

  // If Supabase is configured and the user isn't logged in, show the auth screen
  if (supabase && !authUserId) {
    return (
      <>
        {installBanner}
        <AuthScreen onSignedIn={setAuthUserId} />
      </>
    )
  }

  // ── Routing ──────────────────────────────────────────────────────────────
  if (groupId === 'solo') {
    return (
      <SoloApp
        authUserId={authUserId}
        groupId={groupId}
        groupMembership={groupMembership}
        installBanner={installBanner}
        onSwitchGroup={handleLeaveGroup}
        onEnterGroup={handleGroupSelect}
        onSignOut={handleSignOut}
        showGroupPage={showGroupPage}
        setShowGroupPage={setShowGroupPage}
      />
    )
  }

  return (
    <GroupApp
      authUserId={authUserId}
      groupId={groupId}
      groupMembership={groupMembership}
      installBanner={installBanner}
      onSwitchGroup={handleLeaveGroup}
      onEnterGroup={handleGroupSelect}
      onSignOut={handleSignOut}
      showGroupPage={showGroupPage}
      setShowGroupPage={setShowGroupPage}
    />
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// SoloApp — single-device mode, one profile per device stored in localStorage.
// ─────────────────────────────────────────────────────────────────────────────

interface SoloAppProps {
  authUserId: string | null
  groupId: string
  groupMembership: ReturnType<typeof useGroupMembership>
  installBanner: React.ReactNode
  onSwitchGroup: () => void
  onEnterGroup: (groupId: string, code?: string) => void
  onSignOut: () => void
  showGroupPage: boolean
  setShowGroupPage: (show: boolean) => void
}

function SoloApp({ authUserId, groupId, groupMembership, installBanner, onSwitchGroup, onEnterGroup, onSignOut, showGroupPage, setShowGroupPage }: SoloAppProps) {
  const myProfile   = useMyProfile(authUserId)
  const savedStore  = useSavedRecipes(myProfile.profile ?? null, undefined)
  const recipeStore = useRecipes()

  // Wait while fetching profile from Supabase (returning user on a new device)
  if (myProfile.profileLoading) {
    return <div className={styles.splash}><div className={styles.splashIcon}><UtensilsCrossed size={32} /></div></div>
  }

  // First run — no profile yet
  if (!myProfile.profile) {
    return (
      <>
        {installBanner}
        <SetupProfile onCreate={(name, avatar) => myProfile.createProfile(name, avatar)} />
      </>
    )
  }

  return (
    <MainApp
      {...recipeStore}
      activeProfile={myProfile.profile}
      groupId={groupId}
      groupMembership={groupMembership}
      installBanner={installBanner}
      onEnterGroup={onEnterGroup}
      onLeaveGroup={onSwitchGroup}
      onSignOut={onSignOut}
      savedStore={savedStore}
      onSaveProfileData={myProfile.saveProfileData}
      onUpdateIdentity={myProfile.updateIdentity}
      onToggleFavorite={myProfile.toggleFavorite}
      favorites={myProfile.profile.favorites}
      showGroupPage={showGroupPage}
      setShowGroupPage={setShowGroupPage}
    />
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// GroupApp — Supabase-backed, shared across all group members.
// ─────────────────────────────────────────────────────────────────────────────

interface GroupAppProps {
  authUserId: string | null
  groupId: string
  groupMembership: ReturnType<typeof useGroupMembership>
  installBanner: React.ReactNode
  onSwitchGroup: () => void
  onEnterGroup: (groupId: string, code?: string) => void
  onSignOut: () => void
  showGroupPage: boolean
  setShowGroupPage: (show: boolean) => void
}

function GroupApp({ authUserId, groupId, groupMembership, installBanner, onSwitchGroup, onEnterGroup, onSignOut, showGroupPage, setShowGroupPage }: GroupAppProps) {
  const myProfile  = useMyProfile(authUserId)
  const savedStore = useSavedRecipes(myProfile.profile ?? null, groupId)
  const groupCode  = localStorage.getItem('macromenu_group_code') ?? ''

  const recipeStore = useGroupRecipes(
    groupId,
    myProfile.profile?.id ?? null,
    myProfile.profile?.name ?? '',
    myProfile.profile?.avatar ?? null,
  )

  // Wait while fetching profile from Supabase (returning user on a new device)
  if (myProfile.profileLoading) {
    return <div className={styles.splash}><div className={styles.splashIcon}><UtensilsCrossed size={32} /></div></div>
  }

  // First run — no profile yet
  if (!myProfile.profile) {
    return (
      <>
        {installBanner}
        <SetupProfile onCreate={(name, avatar) => myProfile.createProfile(name, avatar)} />
      </>
    )
  }

  return (
    <MainApp
      {...recipeStore}
      activeProfile={myProfile.profile}
      groupId={groupId}
      groupMembership={groupMembership}
      installBanner={installBanner}
      onEnterGroup={onEnterGroup}
      onLeaveGroup={onSwitchGroup}
      onSignOut={onSignOut}
      savedStore={savedStore}
      onSaveProfileData={myProfile.saveProfileData}
      onUpdateIdentity={myProfile.updateIdentity}
      onToggleFavorite={myProfile.toggleFavorite}
      favorites={myProfile.profile.favorites}
      groupCode={groupCode}
      showGroupPage={showGroupPage}
      setShowGroupPage={setShowGroupPage}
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
  groupId: string
  groupMembership: ReturnType<typeof useGroupMembership>
  installBanner: React.ReactNode
  onEnterGroup: (groupId: string, code?: string) => void
  onLeaveGroup: () => void
  onSignOut: () => void
  savedStore: SavedStore
  onSaveProfileData: (data: ProfileData) => void
  onUpdateIdentity: (name: string, avatar: string | null) => void
  onToggleFavorite: (recipeId: string) => void
  favorites: string[]
  groupCode?: string               // shown in header when in group mode
  showGroupPage: boolean
  setShowGroupPage: (show: boolean) => void
}

type RecipeSource = 'my' | 'recommended' | 'saved' | 'coach'

function MainApp({
  recipes, addRecipe, updateRecipe, deleteRecipe,
  activeProfile, groupId, groupMembership, installBanner,
  onEnterGroup, onLeaveGroup, onSignOut,
  savedStore,
  onSaveProfileData, onUpdateIdentity, onToggleFavorite,
  favorites, groupCode, showGroupPage, setShowGroupPage,
}: MainAppProps) {
  const [search,            setSearch]            = useState('')
  const [activeCategory,    setActiveCategory]    = useState<Category>('All')
  const [macroFilters,      setMacroFilters]      = useState<Set<MacroFilter>>(new Set())
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false)
  const [showProfile,       setShowProfile]       = useState(false)
  const [showSettings,      setShowSettings]      = useState(false)
  const [showFilters,      setShowFilters]      = useState(false)
  const [showDailyLog,      setShowDailyLog]      = useState(false)
  const [showCoachDashboard, setShowCoachDashboard] = useState(false)
  const [sendRecipeTarget,  setSendRecipeTarget]  = useState<Recipe | null>(null)
  const [recipeSource,     setRecipeSource]     = useState<RecipeSource>('my')
  const [showMyRecipes,    setShowMyRecipes]    = useState(true)
  const [showGroupRecipes, setShowGroupRecipes] = useState(true)
  const isGroupMode = Boolean(groupCode)

  // Recommended recipes (Spoonacular, cached 7 days)
  const recommended = useRecommendedRecipes()

  // ── Coach Mode ─────────────────────────────────────────────────────────────
  const isCoach        = activeProfile?.accountType === 'coach' || activeProfile?.accountType === 'admin'
  const coachLink      = useCoachLink(activeProfile?.id ?? null)      // my coach (if I'm a client)
  const coachClients   = useCoachClients(activeProfile?.id ?? null)   // my clients (if I'm a coach)
  const coachRecipes   = useCoachRecipes(activeProfile?.id ?? null)   // recipes sent to me

  // Pick recipe pool based on the active source + my/group sub-filters
  const recipePool: Recipe[] = (() => {
    if (recipeSource === 'recommended') return recommended.recipes
    if (recipeSource === 'saved') return savedStore.savedRecipes
    if (recipeSource === 'coach') return coachRecipes.recipes
    // 'my' source — in group mode apply my/group creator filter
    if (!isGroupMode || (showMyRecipes && showGroupRecipes)) return recipes
    if (!showMyRecipes && !showGroupRecipes) return []
    return recipes.filter(r => {
      const isOwn = !r.creatorId || r.creatorId === activeProfile?.id
      return isOwn ? showMyRecipes : showGroupRecipes
    })
  })()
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
    recipePool.filter(r => {
      const matchCat    = activeCategory === 'All' || r.category === activeCategory
      const matchSearch = !search || r.name.toLowerCase().includes(search.toLowerCase()) || r.description.toLowerCase().includes(search.toLowerCase())
      const matchMacro  = macroFilters.size === 0 || macroFilters.has(dominantMacro(r))
      const matchFav    = !showFavoritesOnly || favorites.includes(r.id)
      return matchCat && matchSearch && matchMacro && matchFav
    }),
    [recipePool, activeCategory, search, macroFilters, showFavoritesOnly, favorites]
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
    if (recipeSource === 'saved') {
      if (confirm('Remove from your saved recipes?')) savedStore.unsaveRecipe(id)
    } else {
      if (confirm('Delete this recipe?')) { deleteRecipe(id); removeFromTray(id) }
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

            {/* Groups — create/join, manage members, requests */}
            <button
              onClick={() => setShowGroupPage(true)}
              className={styles.backupBtn}
              title={groupMembership.group ? `Group: ${groupMembership.group.name}` : 'Groups'}
              style={{ position: 'relative' }}
            >
              <Users size={15} />
              {groupMembership.isAdmin && groupMembership.pendingRequests.length > 0 && (
                <span className={styles.filtersBadge} style={{ position: 'absolute', top: -6, right: -6 }}>
                  {groupMembership.pendingRequests.length}
                </span>
              )}
            </button>

            {/* My Log — daily food diary */}
            <button
              onClick={() => setShowDailyLog(true)}
              className={styles.backupBtn}
              title="My Log"
            >
              <ClipboardList size={15} />
            </button>

            {/* Coach Dashboard — coach accounts only */}
            {isCoach && (
              <button
                onClick={() => setShowCoachDashboard(true)}
                className={styles.backupBtn}
                title="Coach Dashboard"
                style={{ position: 'relative' }}
              >
                <Dumbbell size={15} />
                {coachClients.pendingRequests.length > 0 && (
                  <span className={styles.filtersBadge} style={{ position: 'absolute', top: -6, right: -6 }}>
                    {coachClients.pendingRequests.length}
                  </span>
                )}
              </button>
            )}

            {/* Settings — houses backup, update, sign out */}
            <button
              onClick={() => setShowSettings(true)}
              className={styles.backupBtn}
              title="Settings"
            >
              <SettingsIcon size={15} />
            </button>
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

        {/* Filters button — shows how many filters are active */}
        {(() => {
          const activeCount =
            (activeCategory !== 'All' ? 1 : 0) +
            macroFilters.size +
            (showFavoritesOnly ? 1 : 0) +
            (recipeSource !== 'my' ? 1 : 0) +
            (isGroupMode && recipeSource === 'my' && !showMyRecipes ? 1 : 0) +
            (isGroupMode && recipeSource === 'my' && !showGroupRecipes ? 1 : 0)
          return (
            <div className={styles.filterBar}>
              <button
                className={[styles.filtersBtn, activeCount > 0 ? styles.filtersBtnActive : ''].filter(Boolean).join(' ')}
                onClick={() => setShowFilters(true)}
              >
                <SlidersHorizontal size={14} />
                Filters
                {activeCount > 0 && <span className={styles.filtersBadge}>{activeCount}</span>}
              </button>

              {/* Active filter pills so the user can see what's on */}
              {activeCategory !== 'All' && (
                <span className={styles.activeChip}>
                  {activeCategory}
                  <button onClick={() => setActiveCategory('All')}><X size={10} /></button>
                </span>
              )}
              {showFavoritesOnly && (
                <span className={styles.activeChip}>
                  Favorites
                  <button onClick={() => setShowFavoritesOnly(false)}><X size={10} /></button>
                </span>
              )}
              {Array.from(macroFilters).map(m => (
                <span key={m} className={styles.activeChip}>
                  High {m}
                  <button onClick={() => setMacroFilters(prev => { const n = new Set(prev); n.delete(m); return n })}>
                    <X size={10} />
                  </button>
                </span>
              ))}
              {recipeSource === 'recommended' && (
                <span className={styles.activeChip}>
                  Recommended
                  <button onClick={() => setRecipeSource('my')}><X size={10} /></button>
                </span>
              )}
              {recipeSource === 'saved' && (
                <span className={styles.activeChip}>
                  Saved
                  <button onClick={() => setRecipeSource('my')}><X size={10} /></button>
                </span>
              )}
              {recipeSource === 'coach' && (
                <span className={styles.activeChip}>
                  From Coach
                  <button onClick={() => setRecipeSource('my')}><X size={10} /></button>
                </span>
              )}
              {recipeSource === 'my' && isGroupMode && showMyRecipes && !showGroupRecipes && (
                <span className={styles.activeChip}>
                  My recipes only
                  <button onClick={() => setShowGroupRecipes(true)}><X size={10} /></button>
                </span>
              )}
              {recipeSource === 'my' && isGroupMode && !showMyRecipes && showGroupRecipes && (
                <span className={styles.activeChip}>
                  Group only
                  <button onClick={() => setShowMyRecipes(true)}><X size={10} /></button>
                </span>
              )}
            </div>
          )
        })()}
      </header>

      {/* ── Filter popup ──────────────────────────────────────────────────── */}
      {showFilters && (
        <div className={styles.filterOverlay} onClick={() => setShowFilters(false)}>
          <div className={styles.filterPanel} onClick={e => e.stopPropagation()}>

            <div className={styles.filterPanelHeader}>
              <span className={styles.filterPanelTitle}>Filters</span>
              <button className={styles.filterPanelClose} onClick={() => setShowFilters(false)}>
                <X size={18} />
              </button>
            </div>

            {/* Source selector */}
            <div className={styles.filterSection}>
              <p className={styles.filterSectionLabel}>Source</p>
              <div className={styles.filterChips}>
                <button
                  className={[styles.filterChip, (recipeSource === 'my' && showMyRecipes) ? styles.filterChipActive : ''].filter(Boolean).join(' ')}
                  onClick={() => {
                    if (recipeSource !== 'my') { setRecipeSource('my'); setShowMyRecipes(true); setShowGroupRecipes(true) }
                    else setShowMyRecipes(v => !v)
                  }}
                >
                  My Recipes
                </button>
                {isGroupMode && (
                  <button
                    className={[styles.filterChip, (recipeSource === 'my' && showGroupRecipes) ? styles.filterChipGroup : ''].filter(Boolean).join(' ')}
                    onClick={() => {
                      if (recipeSource !== 'my') { setRecipeSource('my'); setShowMyRecipes(true); setShowGroupRecipes(true) }
                      else setShowGroupRecipes(v => !v)
                    }}
                  >
                    Group Recipes
                  </button>
                )}
                <button
                  className={[styles.filterChip, recipeSource === 'recommended' ? styles.filterChipRecommended : ''].filter(Boolean).join(' ')}
                  onClick={() => setRecipeSource('recommended')}
                >
                  <Sparkles size={12} /> Recommended
                  {recommended.loading && <span style={{ fontSize: '0.7rem', opacity: 0.7 }}> …</span>}
                </button>
                <button
                  className={[styles.filterChip, recipeSource === 'saved' ? styles.filterChipSaved : ''].filter(Boolean).join(' ')}
                  onClick={() => setRecipeSource('saved')}
                >
                  <Bookmark size={12} /> Saved
                </button>
                {coachLink.coach && (
                  <button
                    className={[styles.filterChip, recipeSource === 'coach' ? styles.filterChipRecommended : ''].filter(Boolean).join(' ')}
                    onClick={() => setRecipeSource('coach')}
                  >
                    <Dumbbell size={12} /> From Coach
                  </button>
                )}
              </div>
              {recommended.error && recipeSource === 'recommended' && (
                <p style={{ fontSize: '0.75rem', color: '#f87171', margin: '0.25rem 0 0' }}>
                  {recommended.error}
                </p>
              )}
            </div>

            {/* Category */}
            <div className={styles.filterSection}>
              <p className={styles.filterSectionLabel}>Category</p>
              <div className={styles.filterChips}>
                {CATEGORIES.map(cat => (
                  <button
                    key={cat}
                    className={[styles.filterChip, activeCategory === cat ? styles.filterChipActive : ''].filter(Boolean).join(' ')}
                    onClick={() => setActiveCategory(cat)}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {/* Macro highlights */}
            <div className={styles.filterSection}>
              <p className={styles.filterSectionLabel}>Highlights</p>
              <div className={styles.filterChips}>
                <button
                  className={[styles.filterChip, showFavoritesOnly ? styles.filterChipFav : ''].filter(Boolean).join(' ')}
                  onClick={() => setShowFavoritesOnly(v => !v)}
                >
                  <Heart size={12} /> Favorites
                </button>
                {MACRO_FILTERS.filter(m => m !== 'All').map(m => {
                  const on = macroFilters.has(m)
                  return (
                    <button
                      key={m}
                      className={[
                        styles.filterChip,
                        on && m === 'Protein' ? styles.filterChipProtein : '',
                        on && m === 'Carbs'   ? styles.filterChipCarbs   : '',
                        on && m === 'Fat'     ? styles.filterChipFat     : '',
                      ].filter(Boolean).join(' ')}
                      onClick={() => setMacroFilters(prev => {
                        const next = new Set(prev)
                        next.has(m) ? next.delete(m) : next.add(m)
                        return next
                      })}
                    >
                      High {m}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Clear all */}
            <button
              className={styles.filterClearBtn}
              onClick={() => {
                setActiveCategory('All')
                setMacroFilters(new Set())
                setShowFavoritesOnly(false)
                setRecipeSource('my')
                setShowMyRecipes(true)
                setShowGroupRecipes(true)
                setShowFilters(false)
              }}
            >
              Clear all filters
            </button>

          </div>
        </div>
      )}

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
                isSaved={savedStore.isSaved(recipe.id)}
                onSave={() => savedStore.saveRecipe(recipe)}
                onUnsave={() => savedStore.unsaveRecipe(recipe.id)}
                savers={savedStore.saversMap.get(recipe.id)}
                recipeSource={recipeSource}
                canSendToClient={isCoach && recipeSource === 'my' && coachClients.clients.length > 0}
                onSendToClient={setSendRecipeTarget}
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
          isSaved={savedStore.isSaved(viewRecipe.id)}
          onSave={() => savedStore.saveRecipe(viewRecipe)}
          onUnsave={() => savedStore.unsaveRecipe(viewRecipe.id)}
          savers={savedStore.saversMap.get(viewRecipe.id)}
          recipeSource={recipeSource}
        />
      )}

      {showProfile && activeProfile && (
        <Profile
          initial={activeProfile.profileData}
          profileId={activeProfile.id}
          profileName={activeProfile.name}
          profileAvatar={activeProfile.avatar}
          onSave={onSaveProfileData}
          onUpdateIdentity={onUpdateIdentity}
          onClose={() => setShowProfile(false)}
        />
      )}

      {showGroupPage && (
        <GroupPage
          groupId={groupId}
          myProfileId={activeProfile?.id ?? null}
          membership={groupMembership}
          pickableRecipes={dedupeRecipes([...recipes, ...savedStore.savedRecipes])}
          onViewRecipe={setViewRecipe}
          onEnterGroup={onEnterGroup}
          onLeftGroup={() => { onLeaveGroup(); setShowGroupPage(false) }}
          onClose={() => setShowGroupPage(false)}
        />
      )}

      {showSettings && (
        <Settings
          checking={checking}
          accountType={activeProfile?.accountType ?? 'normal'}
          coachLink={coachLink}
          onExport={handleExport}
          onImport={handleImport}
          onCheckUpdate={handleCheckUpdate}
          onSignOut={onSignOut}
          onEditProfile={() => setShowProfile(true)}
          onClose={() => setShowSettings(false)}
        />
      )}

      {showDailyLog && activeProfile && (
        <DailyLogView
          userId={activeProfile.id}
          profileData={activeProfile.profileData}
          pickableRecipes={dedupeRecipes([...recipes, ...coachRecipes.recipes, ...savedStore.savedRecipes])}
          coach={coachLink.coach}
          isSaved={savedStore.isSaved}
          onSaveRecipe={savedStore.saveRecipe}
          onViewRecipe={setViewRecipe}
          onClose={() => setShowDailyLog(false)}
        />
      )}

      {showCoachDashboard && isCoach && activeProfile && (
        <CoachDashboard
          coachId={activeProfile.id}
          coachName={activeProfile.name}
          coachAvatar={activeProfile.avatar}
          coachCode={activeProfile.coachCode}
          myRecipes={recipes.filter(r => !r.creatorId || r.creatorId === activeProfile.id)}
          onClose={() => setShowCoachDashboard(false)}
        />
      )}

      {sendRecipeTarget && activeProfile && (
        <SendToClientModal
          recipe={sendRecipeTarget}
          clients={coachClients.clients}
          coachId={activeProfile.id}
          coachName={activeProfile.name}
          coachAvatar={activeProfile.avatar}
          onClose={() => setSendRecipeTarget(null)}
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

function dedupeRecipes(recipes: Recipe[]): Recipe[] {
  const seen = new Set<string>()
  return recipes.filter(r => { if (seen.has(r.id)) return false; seen.add(r.id); return true })
}
