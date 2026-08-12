/**
 * groupMessages — one shared 1:many chat thread per group, so members can
 * talk to each other directly instead of only via recipes. See
 * supabase/group_chat.sql for the schema this depends on.
 */
import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from './supabase'
import { GroupMessage, Recipe } from '../types'

function dbToMessage(row: Record<string, unknown>): GroupMessage {
  return {
    id:           row.id as string,
    groupId:      row.group_id as string,
    senderId:     row.sender_id as string,
    body:         row.body as string,
    sentAt:       row.sent_at as string,
    sharedRecipe: (row.shared_recipe as Recipe | null) ?? null,
  }
}

export function useGroupMessages(groupId: string, myUserId: string | null) {
  const inGroup = groupId !== 'solo'

  const [loading,  setLoading]  = useState(true)
  const [messages, setMessages] = useState<GroupMessage[]>([])
  const seenIds = useRef<Set<string>>(new Set())

  const load = useCallback(async () => {
    if (!supabase || !inGroup) { setMessages([]); setLoading(false); return }
    const { data, error } = await supabase
      .from('group_messages').select('*')
      .eq('group_id', groupId).order('sent_at', { ascending: true })
    if (error) console.error('Failed to load group chat:', error.message)
    const rows = (data ?? []).map(dbToMessage)
    seenIds.current = new Set(rows.map(r => r.id))
    setMessages(rows)
    setLoading(false)
  }, [groupId, inGroup])

  useEffect(() => { load() }, [load])

  // New messages are appended directly from the realtime payload rather than
  // re-fetching the whole thread, so a busy chat doesn't re-query on every message.
  useEffect(() => {
    if (!supabase || !inGroup) return
    const channel = supabase
      .channel(`group_messages_${groupId}`)
      .on('postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'group_messages', filter: `group_id=eq.${groupId}` },
        (payload) => {
          const row = dbToMessage(payload.new as Record<string, unknown>)
          if (seenIds.current.has(row.id)) return
          seenIds.current.add(row.id)
          setMessages(prev => [...prev, row])
        })
      .subscribe()
    return () => { supabase!.removeChannel(channel) }
  }, [groupId, inGroup])

  async function sendMessage(body: string, recipe?: Recipe) {
    if (!supabase || !myUserId) return
    if (!body.trim() && !recipe) return
    const { error } = await supabase
      .from('group_messages')
      .insert({ group_id: groupId, sender_id: myUserId, body: body.trim(), shared_recipe: recipe ?? null })
    if (error) console.error('Failed to send group message:', error.message)
  }

  return { loading, messages, sendMessage }
}
