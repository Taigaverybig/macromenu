/**
 * GroupChat — one shared chat thread for everyone in the group (the "Chat"
 * tab in GroupPage.tsx). Unlike the 1:1 coach/client MessageThread, every
 * message needs to show who sent it, so this looks up sender name/avatar
 * from the member list GroupPage already has loaded — no extra fetch.
 */
import React, { useState, useEffect, useRef } from 'react'
import { Send } from 'lucide-react'
import { GroupMember } from '../types'
import { useGroupMessages } from '../store/groupMessages'
import { isSameLocalDay, formatDateSeparator } from '../lib/chatDates'
import styles from './GroupPage.module.css'

interface Props {
  groupId: string
  myUserId: string
  members: GroupMember[]
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

export default function GroupChat({ groupId, myUserId, members }: Props) {
  const { loading, messages, sendMessage } = useGroupMessages(groupId, myUserId)
  const [draft, setDraft] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => { bottomRef.current?.scrollIntoView({ block: 'end' }) }, [messages.length])

  function senderInfo(id: string) {
    const m = members.find(x => x.id === id)
    return { name: m?.name ?? 'Former member', avatar: m?.avatar ?? null }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!draft.trim()) return
    sendMessage(draft)
    setDraft('')
  }

  return (
    <div className={styles.chatCard}>
      <div className={styles.chatMessages}>
        {loading && <p className={styles.empty}>Loading…</p>}
        {!loading && messages.length === 0 && <p className={styles.empty}>No messages yet — say hi 👋</p>}
        {messages.map((msg, idx) => {
          const mine = msg.senderId === myUserId
          const sender = senderInfo(msg.senderId)
          const showDateSeparator = idx === 0 || !isSameLocalDay(messages[idx - 1].sentAt, msg.sentAt)
          return (
            <React.Fragment key={msg.id}>
              {showDateSeparator && (
                <div className={styles.chatDateSeparator}><span>{formatDateSeparator(msg.sentAt)}</span></div>
              )}
              <div className={mine ? styles.chatGroupMine : styles.chatGroupTheirs}>
                {!mine && (
                  <div className={styles.chatSenderRow}>
                    <div className={styles.chatAvatar}>
                      {sender.avatar
                        ? <img src={sender.avatar} alt={sender.name} className={styles.avatarImg} />
                        : <span className={styles.avatarInitial}>{sender.name[0]?.toUpperCase() ?? '?'}</span>
                      }
                    </div>
                    <span className={styles.chatSenderName}>{sender.name}</span>
                  </div>
                )}
                <div className={mine ? styles.chatBubbleMine : styles.chatBubbleTheirs}>
                  <span className={styles.chatBody}>{msg.body}</span>
                  <span className={styles.chatTime}>{formatTime(msg.sentAt)}</span>
                </div>
              </div>
            </React.Fragment>
          )
        })}
        <div ref={bottomRef} />
      </div>

      <form className={styles.chatInputRow} onSubmit={handleSubmit}>
        <input
          className={styles.chatInput}
          placeholder="Message the group…"
          value={draft}
          onChange={e => setDraft(e.target.value)}
          maxLength={2000}
        />
        <button type="submit" className={styles.chatSendBtn} disabled={!draft.trim()}>
          <Send size={16} />
        </button>
      </form>
    </div>
  )
}
