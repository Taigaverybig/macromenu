/**
 * DailyLogView — "My Log": today's (or any day's) food diary, grouped into
 * Breakfast/Lunch/Dinner/Snack, with totals vs. the user's macro targets.
 * This is the real data source the Coach Dashboard reads for a client.
 */
import React, { useState } from 'react'
import { X, ChevronLeft, ChevronRight, Calendar, Plus, Trash2, MessageCircle } from 'lucide-react'
import { ProfileData, UserProfile, Recipe, MealSlot, FoodLogEntry } from '../types'
import { useFoodLog, MEAL_SLOTS, todayLocalDate, addDays, MacroSums } from '../store/foodLog'
import { calcMacroTargets, MacroTargets } from '../lib/macroTargets'
import MessageThread from './MessageThread'
import LogCalendar from './LogCalendar'
import styles from './DailyLogView.module.css'

interface Props {
  userId: string
  profileData: ProfileData | null
  pickableRecipes: Recipe[]
  coach: UserProfile | null
  isSaved?: (recipeId: string) => boolean
  onSaveRecipe?: (recipe: Recipe) => Promise<void>
  onViewRecipe?: (recipe: Recipe) => void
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

export default function DailyLogView({ userId, profileData, pickableRecipes, coach, isSaved, onSaveRecipe, onViewRecipe, onClose }: Props) {
  const [date, setDate] = useState(todayLocalDate())
  const log = useFoodLog(userId, date)
  const [openSlot, setOpenSlot] = useState<MealSlot | null>(null)
  const [showMessages, setShowMessages] = useState(false)
  const [showCalendar, setShowCalendar] = useState(false)

  const targets = profileData ? calcMacroTargets(profileData) : null
  const isFuture = date > todayLocalDate()

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>My Log</h1>
        <button className={styles.closeBtn} onClick={onClose}><X size={22} /></button>
      </div>

      <div className={styles.body}>

        <div className={styles.dateNav}>
          <button className={styles.dateNavBtn} onClick={() => setDate(d => addDays(d, -1))}><ChevronLeft size={16} /></button>
          <span className={styles.dateLabel}>{formatDateLabel(date)}</span>
          <button className={styles.dateNavBtn} disabled={isFuture} onClick={() => setDate(d => addDays(d, 1))}><ChevronRight size={16} /></button>
          <button className={styles.dateNavBtn} onClick={() => setShowCalendar(true)} aria-label="View year calendar"><Calendar size={16} /></button>
        </div>

        {showCalendar && (
          <LogCalendar
            userId={userId}
            profileData={profileData}
            selectedDate={date}
            onSelectDate={setDate}
            onClose={() => setShowCalendar(false)}
          />
        )}

        {coach && (
          <div className={styles.coachBanner} onClick={() => setShowMessages(v => !v)}>
            <div className={styles.coachBannerLeft}>
              <MessageCircle size={16} />
              <span className={styles.coachBannerText}>Message {coach.name}</span>
            </div>
          </div>
        )}
        {coach && showMessages && (
          <div style={{ marginBottom: '1rem' }}>
            <MessageThread
              coachId={coach.id}
              clientId={userId}
              myUserId={userId}
              otherPartyName={coach.name}
              otherPartyAvatar={coach.avatar}
              isSaved={isSaved}
              onSaveRecipe={onSaveRecipe}
              onViewRecipe={onViewRecipe}
            />
          </div>
        )}

        <SummaryCard totals={log.totals} targets={targets} />

        {MEAL_SLOTS.map(slot => (
          <MealSlotCard
            key={slot}
            slot={slot}
            entries={log.byMeal[slot]}
            recipes={pickableRecipes}
            open={openSlot === slot}
            onToggle={() => setOpenSlot(o => o === slot ? null : slot)}
            onLog={async input => { await log.logEntry(input); setOpenSlot(null) }}
            onDelete={log.deleteEntry}
          />
        ))}

      </div>
    </div>
  )
}

// ── Summary ──────────────────────────────────────────────────────────────────

function CalorieRing({ current, target }: { current: number; target: number }) {
  const pct = Math.max(0, Math.min(100, Math.round((current / target) * 100)))
  const r = 60
  const c = 2 * Math.PI * r
  const offset = c - (pct / 100) * c
  return (
    <div className={styles.ringWrap}>
      <svg width={140} height={140} viewBox="0 0 140 140" className={styles.ringSvg}>
        <circle cx={70} cy={70} r={r} className={styles.ringTrack} />
        <circle
          cx={70} cy={70} r={r}
          className={styles.ringFill}
          strokeDasharray={c}
          strokeDashoffset={offset}
        />
      </svg>
      <div className={styles.ringCenter}>
        <span className={styles.ringNum}>{Math.round(current)}</span>
        <span className={styles.ringUnit}>of {target} kcal</span>
      </div>
    </div>
  )
}

function SummaryCard({ totals, targets }: { totals: MacroSums; targets: MacroTargets | null }) {
  return (
    <div className={styles.summaryCard}>
      {targets ? (
        <CalorieRing current={totals.calories} target={targets.dailyCalories} />
      ) : (
        <div className={styles.summaryRow}>
          <span className={styles.summaryCalories}>{Math.round(totals.calories)} kcal</span>
        </div>
      )}
      <div className={styles.summaryMacros}>
        <div className={styles.summaryMacro}>
          <span className={`${styles.summaryMacroVal} ${styles.colorProtein}`}>
            {Math.round(totals.protein)}{targets ? `/${targets.protein}` : ''}g
          </span>
          <span className={styles.summaryMacroLabel}>Protein</span>
        </div>
        <div className={styles.summaryMacro}>
          <span className={`${styles.summaryMacroVal} ${styles.colorCarbs}`}>
            {Math.round(totals.carbs)}{targets ? `/${targets.carbs}` : ''}g
          </span>
          <span className={styles.summaryMacroLabel}>Carbs</span>
        </div>
        <div className={styles.summaryMacro}>
          <span className={`${styles.summaryMacroVal} ${styles.colorFat}`}>
            {Math.round(totals.fat)}{targets ? `/${targets.fat}` : ''}g
          </span>
          <span className={styles.summaryMacroLabel}>Fat</span>
        </div>
      </div>
      {!targets && <p className={styles.noTargets}>Set your goals in Profile to see targets here.</p>}
    </div>
  )
}

// ── Meal slot ────────────────────────────────────────────────────────────────

interface LogInput { mealSlot: MealSlot; name: string; calories: number; protein: number; carbs: number; fat: number }

function MealSlotCard({ slot, entries, recipes, open, onToggle, onLog, onDelete }: {
  slot: MealSlot
  entries: FoodLogEntry[]
  recipes: Recipe[]
  open: boolean
  onToggle: () => void
  onLog: (input: LogInput) => void
  onDelete: (id: string) => void
}) {
  const subtotal = entries.reduce((s, e) => s + e.calories, 0)

  return (
    <div className={styles.slotCard}>
      <div className={styles.slotHeader}>
        <div>
          <span className={styles.slotTitle}>{SLOT_LABEL[slot]}</span>
          {subtotal > 0 && <span className={styles.slotTotal}> · {Math.round(subtotal)} kcal</span>}
        </div>
        <button className={styles.addBtn} onClick={onToggle}><Plus size={13} /> Add</button>
      </div>

      {entries.length === 0 && <p className={styles.slotEmpty}>Nothing logged yet.</p>}
      {entries.map(e => (
        <div key={e.id} className={styles.entryRow}>
          <span className={styles.entryName}>{e.name}</span>
          <div className={styles.entryMacros}>
            <span>{Math.round(e.calories)} kcal</span>
            <button className={styles.entryDeleteBtn} onClick={() => onDelete(e.id)}><Trash2 size={13} /></button>
          </div>
        </div>
      ))}

      {open && <LogEntryForm slot={slot} recipes={recipes} onSubmit={onLog} onCancel={onToggle} />}
    </div>
  )
}

// ── Log-a-meal form ──────────────────────────────────────────────────────────

function LogEntryForm({ slot, recipes, onSubmit, onCancel }: {
  slot: MealSlot
  recipes: Recipe[]
  onSubmit: (input: LogInput) => void
  onCancel: () => void
}) {
  const [tab, setTab] = useState<'recipe' | 'freeform'>(recipes.length > 0 ? 'recipe' : 'freeform')
  const [search, setSearch] = useState('')
  const [freeName,    setFreeName]    = useState('')
  const [freeCal,     setFreeCal]     = useState('')
  const [freeProtein, setFreeProtein] = useState('')
  const [freeCarbs,   setFreeCarbs]   = useState('')
  const [freeFat,     setFreeFat]     = useState('')

  const filtered = recipes
    .filter(r => r.name.toLowerCase().includes(search.toLowerCase()))
    .slice(0, 25)

  function submitFreeform(e: React.FormEvent) {
    e.preventDefault()
    if (!freeName.trim()) return
    onSubmit({
      mealSlot: slot, name: freeName.trim(),
      calories: Number(freeCal) || 0, protein: Number(freeProtein) || 0,
      carbs: Number(freeCarbs) || 0, fat: Number(freeFat) || 0,
    })
  }

  return (
    <div className={styles.logForm}>
      <div className={styles.logFormTabs}>
        <button
          className={`${styles.logFormTab} ${tab === 'recipe' ? styles.logFormTabActive : ''}`}
          onClick={() => setTab('recipe')}
        >
          From a recipe
        </button>
        <button
          className={`${styles.logFormTab} ${tab === 'freeform' ? styles.logFormTabActive : ''}`}
          onClick={() => setTab('freeform')}
        >
          Freeform
        </button>
      </div>

      {tab === 'recipe' ? (
        <>
          <input
            className={styles.searchInput}
            placeholder="Search your recipes…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            autoFocus
          />
          <div className={styles.recipePickList}>
            {filtered.length === 0 && <p className={styles.pickEmpty}>No recipes match.</p>}
            {filtered.map(r => (
              <button
                key={r.id}
                type="button"
                className={styles.recipePickRow}
                onClick={() => onSubmit({
                  mealSlot: slot, name: r.name,
                  calories: r.totalCalories, protein: r.totalProtein, carbs: r.totalCarbs, fat: r.totalFat,
                })}
              >
                <span>{r.name}</span>
                <span className={styles.recipePickMacros}>{Math.round(r.totalCalories)} kcal</span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <form onSubmit={submitFreeform}>
          <div className={styles.freeformGrid}>
            <input
              className={styles.freeformNameInput}
              placeholder="What did you eat?"
              value={freeName}
              onChange={e => setFreeName(e.target.value)}
              autoFocus
            />
            <input type="number" min={0} placeholder="Calories" value={freeCal} onChange={e => setFreeCal(e.target.value)} />
            <input type="number" min={0} placeholder="Protein (g)" value={freeProtein} onChange={e => setFreeProtein(e.target.value)} />
            <input type="number" min={0} placeholder="Carbs (g)" value={freeCarbs} onChange={e => setFreeCarbs(e.target.value)} />
            <input type="number" min={0} placeholder="Fat (g)" value={freeFat} onChange={e => setFreeFat(e.target.value)} />
          </div>
          <div className={styles.logFormActions}>
            <button type="submit" className={styles.logSubmitBtn} disabled={!freeName.trim()}>Log it</button>
            <button type="button" className={styles.logCancelBtn} onClick={onCancel}>Cancel</button>
          </div>
        </form>
      )}

      {tab === 'recipe' && (
        <div className={styles.logFormActions} style={{ marginTop: '0.5rem' }}>
          <button type="button" className={styles.logCancelBtn} onClick={onCancel}>Cancel</button>
        </div>
      )}
    </div>
  )
}
