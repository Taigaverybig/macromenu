/**
 * groupAdmin — group membership, roles, and join-request management.
 *
 * All privileged actions (accept/decline, promote/demote, kick, transfer,
 * settings, delete) call Postgres functions via `supabase.rpc(...)` so the
 * database enforces who's allowed to do what, not the client. See
 * `supabase/groups_v2.sql` for the schema and functions this hook depends on.
 *
 * Recipes are unaffected — `useGroupRecipes` in groupStore.ts is unchanged.
 */
import { useState, useEffect, useCallback } from 'react'
import { supabase } from './supabase'
import { UserProfile, Group, GroupMember, GroupRole, JoinRequest } from '../types'

function dbToGroup(row: Record<string, unknown>): Group {
  return {
    id:          row.id as string,
    code:        row.code as string,
    name:        row.name as string,
    description: (row.description as string) ?? '',
    maxMembers:  (row.max_members as number | null) ?? null,
    leaderId:    row.leader_id as string,
  }
}

function dbToRequest(row: Record<string, unknown>, profile?: UserProfile): JoinRequest {
  return {
    id:          row.id as string,
    groupId:     row.group_id as string,
    userId:      row.user_id as string,
    status:      row.status as JoinRequest['status'],
    requestedAt: row.requested_at as string,
    resolvedAt:  (row.resolved_at as string | null) ?? null,
    name:        profile?.name ?? '',
    avatar:      profile?.avatar ?? null,
  }
}

/**
 * Look up a group's invite code by id. Used when a requester's join request
 * gets accepted — at that point they're a member, so RLS allows the read,
 * and the code is needed to enter the group (App.tsx stores it alongside
 * the group id for `isGroupMode` checks elsewhere in the app).
 */
export async function getGroupCode(groupId: string): Promise<string | null> {
  if (!supabase) return null
  const { data } = await supabase.from('groups').select('code').eq('id', groupId).maybeSingle()
  return (data?.code as string) ?? null
}

/** Batch-fetch user_profiles for a set of ids, keyed by id. */
async function fetchProfilesByIds(ids: string[]): Promise<Map<string, UserProfile>> {
  const map = new Map<string, UserProfile>()
  if (ids.length === 0 || !supabase) return map
  const { data } = await supabase.from('user_profiles').select('*').in('id', ids)
  for (const row of data ?? []) {
    map.set(row.id as string, {
      id:          row.id as string,
      name:        (row.name as string) || '',
      avatar:      (row.avatar as string | null) ?? null,
      profileData: (row.profile_data as UserProfile['profileData']) ?? null,
      favorites:   (row.favorites as string[]) ?? [],
      createdAt:   (row.created_at as string) ?? new Date().toISOString(),
      accountType: (row.account_type as UserProfile['accountType']) || 'normal',
      coachCode:   (row.coach_code as string | null) ?? null,
    })
  }
  return map
}

export function useGroupMembership(groupId: string, authUserId: string | null) {
  const inGroup = groupId !== 'solo'

  const [loading,         setLoading]         = useState(true)
  const [group,           setGroup]           = useState<Group | null>(null)
  const [members,         setMembers]         = useState<GroupMember[]>([])
  const [pendingRequests, setPendingRequests] = useState<JoinRequest[]>([])
  const [myRequests,      setMyRequests]      = useState<JoinRequest[]>([])

  const myRole: GroupRole | null = members.find(m => m.id === authUserId)?.role ?? null
  const isAdmin = myRole === 'leader' || myRole === 'co_leader'

  // ── Load group + members (when in a group) ────────────────────────────────
  const loadGroup = useCallback(async () => {
    if (!supabase || !inGroup) { setGroup(null); setMembers([]); return }

    const [{ data: groupRow, error: groupErr }, { data: memberRows, error: membersErr }] = await Promise.all([
      supabase.from('groups').select('*').eq('id', groupId).maybeSingle(),
      supabase.from('group_members').select('*').eq('group_id', groupId).order('joined_at', { ascending: true }),
    ])
    if (groupErr)   console.error('Failed to load group:', groupErr.message)
    if (membersErr) console.error('Failed to load group members:', membersErr.message)

    if (groupRow) setGroup(dbToGroup(groupRow))

    const rows = memberRows ?? []
    const profiles = await fetchProfilesByIds(rows.map(r => r.user_id as string))
    setMembers(rows.map(r => {
      const p = profiles.get(r.user_id as string)
      return {
        id:          r.user_id as string,
        name:        p?.name ?? '',
        avatar:      p?.avatar ?? null,
        profileData: p?.profileData ?? null,
        favorites:   p?.favorites ?? [],
        createdAt:   p?.createdAt ?? '',
        accountType: p?.accountType ?? 'normal',
        coachCode:   p?.coachCode ?? null,
        role:        r.role as GroupRole,
        joinedAt:    r.joined_at as string,
      }
    }))
  }, [groupId, inGroup])

  // ── Load pending requests (leader/co_leader only) ──────────────────────────
  const loadPendingRequests = useCallback(async (role: GroupRole | null) => {
    if (!supabase || !inGroup || (role !== 'leader' && role !== 'co_leader')) { setPendingRequests([]); return }
    const { data, error } = await supabase
      .from('group_join_requests')
      .select('*')
      .eq('group_id', groupId)
      .eq('status', 'pending')
      .order('requested_at', { ascending: true })
    if (error) console.error('Failed to load pending requests:', error.message)
    const rows = data ?? []
    const profiles = await fetchProfilesByIds(rows.map(r => r.user_id as string))
    setPendingRequests(rows.map(r => dbToRequest(r, profiles.get(r.user_id as string))))
  }, [groupId, inGroup])

  // ── Load my own requests (drives the "no group yet" landing view) ─────────
  const loadMyRequests = useCallback(async () => {
    if (!supabase || !authUserId) { setMyRequests([]); return }
    const { data, error } = await supabase
      .from('group_join_requests')
      .select('*')
      .eq('user_id', authUserId)
      .order('requested_at', { ascending: false })
    if (error) console.error('Failed to load my join requests:', error.message)
    setMyRequests((data ?? []).map(r => dbToRequest(r)))
  }, [authUserId])

  // Initial load whenever the active group or account changes
  useEffect(() => {
    if (!supabase) { setLoading(false); return }
    let cancelled = false
    setLoading(true)
    ;(async () => {
      await loadGroup()
      await loadMyRequests()
      if (!cancelled) setLoading(false)
    })()
    return () => { cancelled = true }
  }, [groupId, authUserId, loadGroup, loadMyRequests])

  // Once membership (and thus myRole) is known, load pending requests if I'm an admin
  useEffect(() => { loadPendingRequests(myRole) }, [myRole, loadPendingRequests])

  // ── Realtime: refetch on relevant changes ──────────────────────────────────
  useEffect(() => {
    if (!supabase) return
    const channel = supabase
      .channel(`group_admin_${groupId}_${authUserId}`)
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'group_members', filter: `group_id=eq.${groupId}` },
        () => loadGroup())
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'group_join_requests', filter: `group_id=eq.${groupId}` },
        () => loadPendingRequests(myRole))
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'group_join_requests', filter: `user_id=eq.${authUserId}` },
        () => loadMyRequests())
      .subscribe()
    return () => { supabase!.removeChannel(channel) }
  }, [groupId, authUserId, myRole, loadGroup, loadPendingRequests, loadMyRequests])

  // ── Actions — thin wrappers around the RPC functions in groups_v2.sql ─────

  async function createGroup(name: string, description: string, maxMembers: number | null) {
    if (!supabase) return { error: 'Not available' }
    const { data, error } = await supabase.rpc('create_group', {
      p_name: name, p_description: description, p_max_members: maxMembers,
    })
    if (error) return { error: error.message }
    const row = Array.isArray(data) ? data[0] : data
    return { id: row.id as string, code: row.code as string }
  }

  async function requestToJoin(code: string): Promise<string | null> {
    if (!supabase) return 'Not available'
    const { error } = await supabase.rpc('request_to_join_group', { p_code: code })
    if (error) return error.message
    await loadMyRequests()
    return null
  }

  /** Calls a group RPC and logs (without throwing) if it fails, so failures are never silent. */
  async function callRpc(fn: string, args: Record<string, unknown>): Promise<string | null> {
    if (!supabase) return 'Not available'
    const { error } = await supabase.rpc(fn, args)
    if (error) { console.error(`${fn} failed:`, error.message); return error.message }
    return null
  }

  async function cancelMyRequest(requestId: string) {
    await callRpc('cancel_join_request', { p_request_id: requestId })
    await loadMyRequests()
  }

  async function acceptRequest(requestId: string) {
    return callRpc('accept_join_request', { p_request_id: requestId })
  }

  async function declineRequest(requestId: string) {
    return callRpc('decline_join_request', { p_request_id: requestId })
  }

  async function promote(userId: string) {
    return callRpc('promote_to_co_leader', { p_group_id: groupId, p_user_id: userId })
  }

  async function demote(userId: string) {
    return callRpc('demote_to_member', { p_group_id: groupId, p_user_id: userId })
  }

  async function kick(userId: string) {
    return callRpc('kick_member', { p_group_id: groupId, p_user_id: userId })
  }

  async function transferLeadership(userId: string) {
    return callRpc('transfer_leadership', { p_group_id: groupId, p_new_leader_id: userId })
  }

  async function updateSettings(name: string, description: string, maxMembers: number | null) {
    const err = await callRpc('update_group_settings', {
      p_group_id: groupId, p_name: name, p_description: description, p_max_members: maxMembers,
    })
    await loadGroup()
    return err
  }

  async function deleteGroup() {
    return callRpc('delete_group', { p_group_id: groupId })
  }

  async function leaveGroup() {
    return callRpc('leave_group', { p_group_id: groupId })
  }

  return {
    loading, group, members, myRole, isAdmin, pendingRequests, myRequests,
    createGroup, requestToJoin, cancelMyRequest, acceptRequest, declineRequest,
    promote, demote, kick, transferLeadership, updateSettings, deleteGroup, leaveGroup,
  }
}
