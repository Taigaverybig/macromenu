/**
 * GroupChat — one shared chat thread for everyone in the group (the "Chat"
 * tab in GroupPage.tsx). Unlike the 1:1 coach/client MessageThread, every
 * message needs to show who sent it, so this looks up sender name/avatar
 * from the member list GroupPage already has loaded — no extra fetch.
 */
import React, { useState, useEffect, useRef } from 'react'
import { Send, UtensilsCrossed } from 'lucide-react'
import { GroupMember, Recipe } from '../types'
import { useGroupMessages } from '../store/groupMessages'
import { isSameLocalDay, formatDateSeparator } from '../lib/chatDates'
import styles from './GroupPage.module.css'

interface Props {
  groupId: string
  myUserId: string
  members: GroupMember[]
  /** Recipes members can suggest into the chat — own + group + saved, already deduped by the caller. */
  pickableRecipes?: Recipe[]
  onViewRecipe?: (recipe: Recipe) => void
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

export default function GroupChat({ groupId, myUserId, members, pickableRecipes, onViewRecipe }: Props) {
  const { loading, messages, sendMessage } = useGroupMessages(groupId, myUserId)
  const [draft, setDraft] = useState('')
  const [showPicker, setShowPicker] = useState(false)
  const [pickerSearch, setPickerSearch] = useState('')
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

  function suggestRecipe(recipe: Recipe) {
    sendMessage('', recipe)
    setShowPicker(false)
    setPickerSearch('')
  }

  const canSuggest = Boolean(pickableRecipes && pickableRecipes.length > 0)
  const filteredRecipes = (pickableRecipes ?? [])
    .filter(r => r.name.toLowerCase().includes(pickerSearch.toLowerCase()))
    .slice(0, 25)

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
                {msg.sharedRecipe ? (
                  <button
                    type="button"
                    className={mine ? styles.chatRecipeMine : styles.chatRecipeTheirs}
                    onClick={() => onViewRecipe?.(msg.sharedRecipe!)}
                  >
                    <div className={styles.chatRecipeThumb}>
                      {msg.sharedRecipe.image
                        ? <img src={msg.sharedRecipe.image} alt={msg.sharedRecipe.name} className={styles.chatRecipeThumbImg} />
                        : <span className={styles.chatRecipeThumbPlaceholder}>🍽️</span>
                      }
                    </div>
                    <div className={styles.chatRecipeInfo}>
                      <span className={styles.chatRecipeName}>{msg.sharedRecipe.name}</span>
                      <span className={styles.chatRecipeMacros}>{Math.round(msg.sharedRecipe.totalCalories)} kcal</span>
                    </div>
                    <span className={styles.chatTime}>{formatTime(msg.sentAt)}</span>
                  </button>
                ) : (
                  <div className={mine ? styles.chatBubbleMine : styles.chatBubbleTheirs}>
                    <span className={styles.chatBody}>{msg.body}</span>
                    <span className={styles.chatTime}>{formatTime(msg.sentAt)}</span>
                  </div>
                )}
              </div>
            </React.Fragment>
          )
        })}
        <div ref={bottomRef} />
      </div>

      {showPicker && (
        <div className={styles.chatRecipePicker}>
          <input
            className={styles.chatRecipePickerSearch}
            placeholder="Search recipes to suggest…"
            value={pickerSearch}
            onChange={e => setPickerSearch(e.target.value)}
            autoFocus
          />
          {filteredRecipes.length === 0 && <p className={styles.chatRecipePickerEmpty}>No recipes match.</p>}
          {filteredRecipes.map(r => (
            <button key={r.id} type="button" className={styles.chatRecipePickerRow} onClick={() => suggestRecipe(r)}>
              <div className={styles.chatRecipeThumb}>
                {r.image
                  ? <img src={r.image} alt={r.name} className={styles.chatRecipeThumbImg} />
                  : <span className={styles.chatRecipeThumbPlaceholder}>🍽️</span>
                }
              </div>
              <span>{r.name}</span>
              <span className={styles.chatRecipePickerMacros}>{Math.round(r.totalCalories)} kcal</span>
            </button>
          ))}
        </div>
      )}

      <form className={styles.chatInputRow} onSubmit={handleSubmit}>
        {canSuggest && (
          <button
            type="button"
            className={styles.chatSuggestBtn}
            onClick={() => setShowPicker(v => !v)}
            aria-label="Suggest a recipe"
            title="Suggest a recipe"
          >
            <UtensilsCrossed size={16} />
          </button>
        )}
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
