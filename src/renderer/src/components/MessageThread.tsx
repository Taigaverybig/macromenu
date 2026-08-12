/**
 * MessageThread — reusable 1:1 chat UI between a coach and one client.
 * Used inline inside DailyLogView (client side) and ClientDetail (coach side).
 *
 * Coaches can attach one of their own recipes to a message (myRecipes prop);
 * it renders as an "invite" card with their signature. Clients can Accept it
 * (isSaved/onSaveRecipe props) — Accept reuses the same saved-recipes
 * mechanism a "From Coach" recipe already uses elsewhere in the app.
 */
import React, { useState, useEffect, useRef } from 'react'
import { Send, Paperclip, X, Check } from 'lucide-react'
import { useCoachMessages } from '../store/coachMessages'
import { Recipe } from '../types'
import { isSameLocalDay, formatDateSeparator } from '../lib/chatDates'
import styles from './MessageThread.module.css'

interface Props {
  coachId: string
  clientId: string
  myUserId: string
  otherPartyName: string
  otherPartyAvatar: string | null
  myRecipes?: Recipe[]
  isSaved?: (recipeId: string) => boolean
  onSaveRecipe?: (recipe: Recipe) => Promise<void>
  onViewRecipe?: (recipe: Recipe) => void
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

export default function MessageThread({
  coachId, clientId, myUserId, otherPartyName, otherPartyAvatar,
  myRecipes, isSaved, onSaveRecipe, onViewRecipe,
}: Props) {
  const { loading, messages, sendMessage, markThreadRead } = useCoachMessages(coachId, clientId, myUserId)
  const [draft, setDraft] = useState('')
  const [attachedRecipe, setAttachedRecipe] = useState<Recipe | null>(null)
  const [showPicker, setShowPicker] = useState(false)
  const [pickerSearch, setPickerSearch] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)

  const canAttach = Boolean(myRecipes && myRecipes.length > 0)
  const canAccept = Boolean(onSaveRecipe && isSaved)

  useEffect(() => { markThreadRead() }, [messages.length])
  useEffect(() => { bottomRef.current?.scrollIntoView({ block: 'end' }) }, [messages.length])

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!draft.trim() && !attachedRecipe) return
    sendMessage(draft, attachedRecipe ?? undefined)
    setDraft('')
    setAttachedRecipe(null)
  }

  function pickRecipe(recipe: Recipe) {
    setAttachedRecipe(recipe)
    setShowPicker(false)
    setPickerSearch('')
  }

  async function handleAccept(recipe: Recipe) {
    if (!onSaveRecipe) return
    await onSaveRecipe({
      ...recipe,
      creatorId: '__coach__',
      creatorName: otherPartyName,
      creatorAvatar: otherPartyAvatar,
    })
  }

  const filteredRecipes = (myRecipes ?? [])
    .filter(r => r.name.toLowerCase().includes(pickerSearch.toLowerCase()))
    .slice(0, 25)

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
        {messages.map((m, idx) => {
          const mine = m.senderId === myUserId
          const recipe = m.sharedRecipe
          const showDateSeparator = idx === 0 || !isSameLocalDay(messages[idx - 1].sentAt, m.sentAt)
          return (
            <React.Fragment key={m.id}>
              {showDateSeparator && (
                <div className={styles.dateSeparator}><span>{formatDateSeparator(m.sentAt)}</span></div>
              )}
              <div className={mine ? styles.rowMine : styles.rowTheirs}>
              {recipe ? (
                <div className={styles.bubbleRecipe}>
                  {!mine && (
                    <div className={styles.recipeSignature}>
                      <div className={styles.recipeSignatureAvatar}>
                        {otherPartyAvatar
                          ? <img src={otherPartyAvatar} alt={otherPartyName} className={styles.avatarImg} />
                          : <span className={styles.avatarInitial}>{otherPartyName[0]?.toUpperCase() ?? '?'}</span>
                        }
                      </div>
                      <span>{otherPartyName} suggests a recipe</span>
                    </div>
                  )}
                  <span className={styles.recipeName}>{recipe.name}</span>
                  <span className={styles.recipeMacros}>
                    {Math.round(recipe.totalCalories)} kcal · {Math.round(recipe.totalProtein)}g P · {Math.round(recipe.totalCarbs)}g C · {Math.round(recipe.totalFat)}g F
                  </span>
                  {m.body.trim() && <span className={styles.bubbleBody}>{m.body}</span>}
                  <div className={styles.recipeActions}>
                    {onViewRecipe && (
                      <button type="button" className={styles.viewRecipeBtn} onClick={() => onViewRecipe(recipe)}>View</button>
                    )}
                    {!mine && canAccept && (
                      isSaved!(recipe.id)
                        ? <button type="button" className={styles.acceptedBtn} disabled><Check size={13} /> Added</button>
                        : <button type="button" className={styles.acceptBtn} onClick={() => handleAccept(recipe)}>Accept</button>
                    )}
                  </div>
                  <span className={styles.bubbleTime}>{formatTime(m.sentAt)}</span>
                </div>
              ) : (
                <div className={mine ? styles.bubbleMine : styles.bubbleTheirs}>
                  <span className={styles.bubbleBody}>{m.body}</span>
                  <span className={styles.bubbleTime}>{formatTime(m.sentAt)}</span>
                </div>
              )}
              </div>
            </React.Fragment>
          )
        })}
        <div ref={bottomRef} />
      </div>

      {showPicker && (
        <div className={styles.attachPicker}>
          <input
            className={styles.attachPickerSearch}
            placeholder="Search your recipes…"
            value={pickerSearch}
            onChange={e => setPickerSearch(e.target.value)}
            autoFocus
          />
          {filteredRecipes.length === 0 && <p className={styles.attachPickerEmpty}>No recipes match.</p>}
          {filteredRecipes.map(r => (
            <button key={r.id} type="button" className={styles.attachPickerRow} onClick={() => pickRecipe(r)}>
              <span>{r.name}</span>
              <span className={styles.attachPickerMacros}>{Math.round(r.totalCalories)} kcal</span>
            </button>
          ))}
        </div>
      )}

      {attachedRecipe && (
        <div className={styles.attachChip}>
          <Paperclip size={12} />
          <span>{attachedRecipe.name}</span>
          <button type="button" className={styles.attachChipRemove} onClick={() => setAttachedRecipe(null)}><X size={12} /></button>
        </div>
      )}

      <form className={styles.inputRow} onSubmit={handleSubmit}>
        {canAttach && (
          <button
            type="button"
            className={styles.attachBtn}
            onClick={() => setShowPicker(v => !v)}
            aria-label="Attach a recipe"
          >
            <Paperclip size={16} />
          </button>
        )}
        <input
          className={styles.input}
          placeholder="Message…"
          value={draft}
          onChange={e => setDraft(e.target.value)}
          maxLength={2000}
        />
        <button type="submit" className={styles.sendBtn} disabled={!draft.trim() && !attachedRecipe}>
          <Send size={16} />
        </button>
      </form>
    </div>
  )
}
