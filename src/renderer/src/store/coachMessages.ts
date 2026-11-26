/**
 * coachMessages — 1:1 chat between a coach and one of their linked clients.
 * Requires an active coach_links row (enforced by RLS on insert) — see
 * supabase/coach_mode.sql.
 */
import { useState, useEffect, useCallback } from 'react'
import { supabase } from './supabase'
import { CoachMessage, Recipe } from '../types'

function dbToMessage(row: Record<string, unknown>): CoachMessage {
  return {
    id:           row.id as string,
    coachId:      row.coach_id as string,
    clientId:     row.client_id as string,
    senderId:     row.sender_id as string,
    body:         row.body as string,
    sentAt:       row.sent_at as string,
    readAt:       (row.read_at as string | null) ?? null,
    sharedRecipe: (row.shared_recipe as Recipe | null) ?? null,
  }
}

export function useCoachMessages(coachId: string | null, clientId: string | null, myUserId: string | null) {
  const [loading,  setLoading]  = useState(true)
  const [messages, setMessages] = useState<CoachMessage[]>([])

  const load = useCallback(async () => {
    if (!supabase || !coachId || !clientId) { setMessages([]); setLoading(false); return }
    const { data } = await supabase
      .from('coach_messages').select('*')
      .eq('coach_id', coachId).eq('client_id', clientId)
      .order('sent_at', { ascending: true })
    setMessages((data ?? []).map(dbToMessage))
    setLoading(false)
  }, [coachId, clientId])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (!supabase || !coachId || !clientId) return
    const channel = supabase
      .channel(`coach_messages_${coachId}_${clientId}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'coach_messages',
        filter: `coach_id=eq.${coachId}`,
      }, (payload) => {
        const row = (payload.new ?? payload.old) as Record<string, unknown>
        if (row?.client_id !== clientId) return
        load()
      })
      .subscribe()
    return () => { supabase!.removeChannel(channel) }
  }, [coachId, clientId, load])

  async function sendMessage(body: string, recipe?: Recipe) {
    if (!supabase || !coachId || !clientId || !myUserId) return
    if (!body.trim() && !recipe) return
    // A fresh id (not the coach's original recipe id) so the same recipe sent
    // to multiple clients — or resent — never collides in anyone's saved list.
    const snapshot = recipe ? { ...recipe, id: crypto.randomUUID() } : null
    const { error } = await supabase.from('coach_messages').insert({
      coach_id: coachId, client_id: clientId, sender_id: myUserId,
      body: body.trim(), shared_recipe: snapshot,
    })
    if (error) console.error('Failed to send message:', error.message)
  }

  async function markThreadRead() {
    if (!supabase || !coachId || !clientId || !myUserId) return
    // Routed through mark_thread_read() (see supabase/security_hardening.sql)
    // rather than a direct update: coach_messages no longer grants a client
    // update policy at all, since an update-by-recipient policy without a
    // column restriction let the recipient rewrite body/shared_recipe too,
    // not just flip read_at.
    const { error } = await supabase.rpc('mark_thread_read', { p_coach_id: coachId, p_client_id: clientId })
    if (error) console.error('Failed to mark thread read:', error.message)
  }

  const unreadCount = messages.filter(m => m.senderId !== myUserId && !m.readAt).length

  return { loading, messages, unreadCount, sendMessage, markThreadRead }
}
