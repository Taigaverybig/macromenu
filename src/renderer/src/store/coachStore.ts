/**
 * coachStore — coach ↔ client linking and coach-authored recipe sharing.
 *
 * Linking mirrors groupAdmin.ts's code+approval pattern (request_coach_link /
 * accept_coach_link / decline_coach_link — see supabase/coach_mode.sql) but
 * for a simple 1-coach-to-many-clients relationship: no roles, no slots.
 *
 * Food logs live in store/foodLog.ts — the coach dashboard reads a client's
 * log with the exact same hook a client uses to read their own.
 */
import { useState, useEffect, useCallback } from 'react'
import { supabase } from './supabase'
import { UserProfile, CoachLinkRequest, Recipe } from '../types'

// ── Helpers ───────────────────────────────────────────────────────────────────

function dbToProfile(id: string, row: Record<string, unknown>): UserProfile {
  return {
    id,
    name:        (row.name as string) || '',
    avatar:      (row.avatar as string | null) ?? null,
    profileData: (row.profile_data as UserProfile['profileData']) ?? null,
    favorites:   (row.favorites as string[]) ?? [],
    createdAt:   (row.created_at as string) ?? new Date().toISOString(),
    accountType: (row.account_type as UserProfile['accountType']) || 'normal',
    coachCode:   (row.coach_code as string | null) ?? null,
  }
}

async function fetchProfilesByIds(ids: string[]): Promise<Map<string, UserProfile>> {
  const map = new Map<string, UserProfile>()
  if (ids.length === 0 || !supabase) return map
  const { data } = await supabase.from('user_profiles').select('*').in('id', ids)
  for (const row of data ?? []) map.set(row.id as string, dbToProfile(row.id as string, row))
  return map
}

function dbToRequest(row: Record<string, unknown>, profile?: UserProfile): CoachLinkRequest {
  return {
    id:          row.id as string,
    coachId:     row.coach_id as string,
    clientId:    row.client_id as string,
    status:      row.status as CoachLinkRequest['status'],
    requestedAt: row.requested_at as string,
    resolvedAt:  (row.resolved_at as string | null) ?? null,
    name:        profile?.name ?? '',
    avatar:      profile?.avatar ?? null,
  }
}

// ── useCoachLink — client side: my coach, my link requests ────────────────────

export function useCoachLink(authUserId: string | null) {
  const [loading,  setLoading]  = useState(true)
  const [coach,    setCoach]    = useState<UserProfile | null>(null)
  const [linkId,   setLinkId]   = useState<string | null>(null)
  const [myRequests, setMyRequests] = useState<CoachLinkRequest[]>([])

  const load = useCallback(async () => {
    if (!supabase || !authUserId) { setCoach(null); setLinkId(null); setMyRequests([]); setLoading(false); return }

    const [{ data: linkRow }, { data: reqRows }] = await Promise.all([
      supabase.from('coach_links').select('*').eq('client_id', authUserId).maybeSingle(),
      supabase.from('coach_link_requests').select('*').eq('client_id', authUserId).order('requested_at', { ascending: false }),
    ])

    if (linkRow) {
      const profiles = await fetchProfilesByIds([linkRow.coach_id as string])
      setCoach(profiles.get(linkRow.coach_id as string) ?? null)
      setLinkId(linkRow.id as string)
    } else {
      setCoach(null)
      setLinkId(null)
    }
    setMyRequests((reqRows ?? []).map(r => dbToRequest(r)))
    setLoading(false)
  }, [authUserId])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (!supabase || !authUserId) return
    const channel = supabase
      .channel(`coach_link_client_${authUserId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'coach_links', filter: `client_id=eq.${authUserId}` }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'coach_link_requests', filter: `client_id=eq.${authUserId}` }, load)
      .subscribe()
    return () => { supabase!.removeChannel(channel) }
  }, [authUserId, load])

  async function requestLink(code: string): Promise<string | null> {
    if (!supabase) return 'Not available'
    const { error } = await supabase.rpc('request_coach_link', { p_coach_code: code })
    if (error) return error.message
    await load()
    return null
  }

  async function cancelMyRequest(requestId: string) {
    await supabase?.rpc('cancel_coach_link_request', { p_request_id: requestId })
    await load()
  }

  async function unlink() {
    if (!linkId) return
    await supabase?.from('coach_links').delete().eq('id', linkId)
    await load()
  }

  return { loading, coach, myRequests, requestLink, cancelMyRequest, unlink }
}

// ── useCoachClients — coach side: linked clients + pending requests ──────────

export interface ClientSummary extends UserProfile {
  linkId: string
  linkedAt: string
  lastActiveAt: string | null
}

export function useCoachClients(authUserId: string | null) {
  const [loading,  setLoading]  = useState(true)
  const [clients,  setClients]  = useState<ClientSummary[]>([])
  const [pendingRequests, setPendingRequests] = useState<CoachLinkRequest[]>([])

  const load = useCallback(async () => {
    if (!supabase || !authUserId) { setClients([]); setPendingRequests([]); setLoading(false); return }

    const [{ data: linkRows }, { data: reqRows }] = await Promise.all([
      supabase.from('coach_links').select('*').eq('coach_id', authUserId).order('linked_at', { ascending: true }),
      supabase.from('coach_link_requests').select('*').eq('coach_id', authUserId).eq('status', 'pending').order('requested_at', { ascending: true }),
    ])

    const links = linkRows ?? []
    const clientIds = links.map(l => l.client_id as string)
    const profiles = await fetchProfilesByIds(clientIds)

    // Most recent food-log entry per client, for "last active" — one query,
    // reduced client-side since it's ordered newest-first per client.
    const lastActive = new Map<string, string>()
    if (clientIds.length > 0) {
      const { data: logRows } = await supabase
        .from('food_logs').select('user_id, logged_at')
        .in('user_id', clientIds).order('logged_at', { ascending: false })
      for (const row of logRows ?? []) {
        const uid = row.user_id as string
        if (!lastActive.has(uid)) lastActive.set(uid, row.logged_at as string)
      }
    }

    setClients(links.map(l => {
      const p = profiles.get(l.client_id as string)
      return {
        id: l.client_id as string,
        name: p?.name ?? '', avatar: p?.avatar ?? null,
        profileData: p?.profileData ?? null, favorites: p?.favorites ?? [],
        createdAt: p?.createdAt ?? '', accountType: p?.accountType ?? 'normal', coachCode: p?.coachCode ?? null,
        linkId: l.id as string, linkedAt: l.linked_at as string,
        lastActiveAt: lastActive.get(l.client_id as string) ?? null,
      }
    }))

    const reqProfiles = await fetchProfilesByIds((reqRows ?? []).map(r => r.client_id as string))
    setPendingRequests((reqRows ?? []).map(r => dbToRequest(r, reqProfiles.get(r.client_id as string))))
    setLoading(false)
  }, [authUserId])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (!supabase || !authUserId) return
    const channel = supabase
      .channel(`coach_link_coach_${authUserId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'coach_links', filter: `coach_id=eq.${authUserId}` }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'coach_link_requests', filter: `coach_id=eq.${authUserId}` }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'food_logs' }, load)
      .subscribe()
    return () => { supabase!.removeChannel(channel) }
  }, [authUserId, load])

  async function acceptRequest(requestId: string) {
    await supabase?.rpc('accept_coach_link', { p_request_id: requestId })
  }

  async function declineRequest(requestId: string) {
    await supabase?.rpc('decline_coach_link', { p_request_id: requestId })
  }

  async function removeClient(linkId: string) {
    await supabase?.from('coach_links').delete().eq('id', linkId)
    await load()
  }

  return { loading, clients, pendingRequests, acceptRequest, declineRequest, removeClient }
}

// ── Coach → client recipe sharing ──────────────────────────────────────────────

export function useCoachRecipes(authUserId: string | null) {
  const [recipes, setRecipes] = useState<Recipe[]>([])

  const load = useCallback(async () => {
    if (!supabase || !authUserId) { setRecipes([]); return }
    const { data } = await supabase
      .from('coach_shared_recipes').select('*')
      .eq('client_id', authUserId).order('sent_at', { ascending: false })
    setRecipes((data ?? []).map(row => ({
      ...(row.recipe_data as Recipe),
      id: row.id as string,   // use the share-row id so re-sends / duplicates don't collide
    })))
  }, [authUserId])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (!supabase || !authUserId) return
    const channel = supabase
      .channel(`coach_recipes_${authUserId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'coach_shared_recipes', filter: `client_id=eq.${authUserId}` }, load)
      .subscribe()
    return () => { supabase!.removeChannel(channel) }
  }, [authUserId, load])

  return { recipes }
}

/** Coach action: push a snapshot of one of their own recipes to a linked client. */
export async function sendRecipeToClient(
  coachId: string,
  clientId: string,
  recipe: Recipe,
  coachName: string,
  coachAvatar: string | null,
): Promise<string | null> {
  if (!supabase) return 'Not available'
  const snapshot: Recipe = {
    ...recipe,
    creatorId: '__coach__',
    creatorName: coachName,
    creatorAvatar: coachAvatar,
  }
  const { error } = await supabase.from('coach_shared_recipes').insert({
    coach_id: coachId, client_id: clientId, recipe_data: snapshot,
  })
  return error?.message ?? null
}
