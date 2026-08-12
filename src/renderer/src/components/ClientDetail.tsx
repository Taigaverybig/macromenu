/**
 * ClientDetail — a coach's read-only view of one client's daily log (with
 * date navigation) plus an embedded message thread with that client.
 */
import React, { useState } from 'react'
import { ArrowLeft, X } from 'lucide-react'
import { ClientSummary } from '../store/coachStore'
import { useFoodLog, MEAL_SLOTS, todayLocalDate, addDays } from '../store/foodLog'
import { calcMacroTargets } from '../lib/macroTargets'
import { MealSlot, Recipe } from '../types'
import MessageThread from './MessageThread'
import styles from './CoachDashboard.module.css'

interface Props {
  client: ClientSummary
  coachId: string
  coachName: string
  coachAvatar: string | null
  myRecipes?: Recipe[]
  onBack: () => void
  onClose: () => void
}

const SLOT_LABEL: Record<MealSlot, string> = {
  breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snack',
}

function formatDateLabel(date: string): string {
  const today = todayLocalDate()
  if (date === today) return 'Today'
  if (date === addDays(today, -1)) return 'Yesterday'
  return new Date(date + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
}

export default function ClientDetail({ client, coachId, myRecipes, onBack, onClose }: Props) {
  const [date, setDate] = useState(todayLocalDate())
  const log = useFoodLog(client.id, date)
  const targets = client.profileData ? calcMacroTargets(client.profileData) : null
  const isFuture = date > todayLocalDate()

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div className={styles.headerLeft}>
          <button className={styles.backBtn} onClick={onBack}><ArrowLeft size={20} /></button>
          <h1 className={styles.title}>{client.name}</h1>
        </div>
        <button className={styles.closeBtn} onClick={onClose}><X size={22} /></button>
      </div>

      <div className={styles.body}>

        <div className={styles.dateNav}>
          <button className={styles.dateNavBtn} onClick={() => setDate(d => addDays(d, -1))}>&larr;</button>
          <span className={styles.dateLabel}>{formatDateLabel(date)}</span>
          <button className={styles.dateNavBtn} disabled={isFuture} onClick={() => setDate(d => addDays(d, 1))}>&rarr;</button>
        </div>

        <div className={styles.card}>
          <p className={styles.sectionTitle}>Totals</p>
          <p style={{ margin: 0, fontSize: '1.3rem', fontWeight: 800, color: '#fff' }}>
            {Math.round(log.totals.calories)}{targets ? ` / ${targets.dailyCalories}` : ''} kcal
          </p>
          <p style={{ margin: '0.3rem 0 0', fontSize: '0.82rem', color: '#9ca3af' }}>
            {Math.round(log.totals.protein)}g protein · {Math.round(log.totals.carbs)}g carbs · {Math.round(log.totals.fat)}g fat
            {!targets && ' · no goals set'}
          </p>
        </div>

        {MEAL_SLOTS.map(slot => {
          const entries = log.byMeal[slot]
          const subtotal = entries.reduce((s, e) => s + e.calories, 0)
          return (
            <div key={slot} className={styles.card}>
              <p className={styles.slotTitle}>
                {SLOT_LABEL[slot]}
                {subtotal > 0 && <span className={styles.slotTotal}> · {Math.round(subtotal)} kcal</span>}
              </p>
              {entries.length === 0 && <p className={styles.slotEmpty}>Nothing logged.</p>}
              {entries.map(e => (
                <div key={e.id} className={styles.entryRow}>
                  <span className={styles.entryName}>{e.name}</span>
                  <span className={styles.entryMacro}>{Math.round(e.calories)} kcal</span>
                </div>
              ))}
            </div>
          )
        })}

        <div className={styles.card}>
          <p className={styles.sectionTitle}>Message</p>
          <MessageThread
            coachId={coachId}
            clientId={client.id}
            myUserId={coachId}
            otherPartyName={client.name}
            otherPartyAvatar={client.avatar}
            myRecipes={myRecipes}
          />
        </div>

      </div>
    </div>
  )
}
