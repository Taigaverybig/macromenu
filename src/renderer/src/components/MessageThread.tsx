/**
 * MessageThread — reusable 1:1 chat UI between a coach and one client.
 * Used inline inside DailyLogView (client side) and ClientDetail (coach side).
 */
import React, { useState, useEffect, useRef } from 'react'
import { Send } from 'lucide-react'
import { useCoachMessages } from '../store/coachMessages'
import styles from './MessageThread.module.css'

interface Props {
  coachId: string
  clientId: string
  myUserId: string
  otherPartyName: string
  otherPartyAvatar: string | null
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

export default function MessageThread({ coachId, clientId, myUserId, otherPartyName, otherPartyAvatar }: Props) {
  const { loading, messages, sendMessage, markThreadRead } = useCoachMessages(coachId, clientId, myUserId)
  const [draft, setDraft] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => { markThreadRead() }, [messages.length])
  useEffect(() => { bottomRef.current?.scrollIntoView({ block: 'end' }) }, [messages.length])

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!draft.trim()) return
    sendMessage(draft)
    setDraft('')
  }

  return (
    <div className={styles.thread}>
      <div className={styles.header}>
        <div className={styles.avatar}>
          {otherPartyAvatar
            ? <img src={otherPartyAvatar} alt={otherPartyName} className={styles.avatarImg} />
            : <span className={styles.avatarInitial}>{otherPartyName[0]?.toUpperCase() ?? '?'}</span>
          }
        </div>
        <span className={styles.headerName}>{otherPartyName}</span>
      </div>

      <div className={styles.messages}>
        {loading && <p className={styles.empty}>Loading…</p>}
        {!loading && messages.length === 0 && <p className={styles.empty}>No messages yet — say hi 👋</p>}
        {messages.map(m => {
          const mine = m.senderId === myUserId
          return (
            <div key={m.id} className={mine ? styles.rowMine : styles.rowTheirs}>
              <div className={mine ? styles.bubbleMine : styles.bubbleTheirs}>
                <span className={styles.bubbleBody}>{m.body}</span>
                <span className={styles.bubbleTime}>{formatTime(m.sentAt)}</span>
              </div>
            </div>
          )
        })}
        <div ref={bottomRef} />
      </div>

      <form className={styles.inputRow} onSubmit={handleSubmit}>
        <input
          className={styles.input}
          placeholder="Message…"
          value={draft}
          onChange={e => setDraft(e.target.value)}
          maxLength={2000}
        />
        <button type="submit" className={styles.sendBtn} disabled={!draft.trim()}>
          <Send size={16} />
        </button>
      </form>
    </div>
  )
}
