import React, { useState, useRef } from 'react'
import { ProfileData, ActivityLevel } from '../types'
import { X, Camera } from 'lucide-react'
import styles from './Profile.module.css'

interface Props {
  initial: ProfileData | null
  profileName?: string
  profileAvatar?: string | null
  onSave: (data: ProfileData) => void
  onUpdateIdentity?: (name: string, avatar: string | null) => void
  onClose: () => void
  /** Current group code (shown when already in a group) */
  currentGroupCode?: string
  /** Called with a 6-char code; returns an error string or null on success */
  onJoinGroup?: (code: string) => Promise<string | null>
  /** Called to create a new group; returns { code } or null on failure */
  onCreateGroup?: (name: string) => Promise<{ code: string } | null>
}

const ACTIVITY_OPTIONS: { value: ActivityLevel; label: string; sub: string }[] = [
  { value: 'sedentary',   label: 'Sedentary',   sub: 'Little or no exercise' },
  { value: 'light',       label: 'Light',        sub: 'Exercise 1–3 days/week' },
  { value: 'moderate',    label: 'Moderate',     sub: 'Exercise 3–5 days/week' },
  { value: 'active',      label: 'Active',       sub: 'Exercise 6–7 days/week' },
  { value: 'very_active', label: 'Very Active',  sub: 'Twice daily / hard labor' },
]

const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, number> = {
  sedentary:   1.2,
  light:       1.375,
  moderate:    1.55,
  active:      1.725,
  very_active: 1.9,
}

const DEFAULT_FORM: ProfileData = {
  gender: 'M', age: 22, height: 178,
  weight: 80, bodyFat: 20,
  goalWeight: 85, goalBodyFat: 15,
  timeframe: 3, activityLevel: 'moderate',
}

interface Targets {
  bmr: number; tdee: number; dailyCalories: number
  protein: number; fat: number; carbs: number
  surplusPerDay: number; weeklyChange: number
  currentLBM: number; goalLBM: number; leanChange: number; fatChange: number
}

function round1(n: number) { return Math.round(n * 10) / 10 }

function calc(p: ProfileData): Targets {
  // Mifflin-St Jeor BMR based on current stats
  const bmr = p.gender === 'M'
    ? 10 * p.weight + 6.25 * p.height - 5 * p.age + 5
    : 10 * p.weight + 6.25 * p.height - 5 * p.age - 161
  const tdee = bmr * ACTIVITY_MULTIPLIERS[p.activityLevel]
  const days = p.timeframe * 30.44

  // Current and goal body composition
  const currentLBM = p.weight * (1 - p.bodyFat / 100)
  const currentFat = p.weight * (p.bodyFat / 100)
  const goalLBM    = p.goalWeight * (1 - p.goalBodyFat / 100)
  const goalFat    = p.goalWeight * (p.goalBodyFat / 100)

  // Energy cost of composition change:
  //   Fat tissue  ≈ 7 700 kcal / kg
  //   Lean tissue ≈ 2 500 kcal / kg (muscle is mostly water; ~25% protein by energy)
  const leanChange    = goalLBM - currentLBM
  const fatChange     = goalFat - currentFat
  const totalCals     = fatChange * 7700 + leanChange * 2500
  const surplusPerDay = totalCals / days

  // Apply a minimum safe calorie floor of 1 200 kcal
  const dailyCalories = Math.max(1200, tdee + surplusPerDay)

  // Protein: 2.2 g per kg of whichever lean mass is higher (current or goal)
  const targetLBM = Math.max(currentLBM, goalLBM)
  const protein   = Math.round(targetLBM * 2.2)
  const fat       = Math.round((dailyCalories * 0.25) / 9)
  const carbs     = Math.max(0, Math.round((dailyCalories - protein * 4 - fat * 9) / 4))

  const weeklyChange = round1((p.goalWeight - p.weight) / (p.timeframe * 4.33))

  return {
    bmr: Math.round(bmr), tdee: Math.round(tdee),
    dailyCalories: Math.round(dailyCalories),
    protein, fat, carbs,
    surplusPerDay: Math.round(surplusPerDay),
    weeklyChange,
    currentLBM: round1(currentLBM),
    goalLBM:    round1(goalLBM),
    leanChange: round1(leanChange),
    fatChange:  round1(fatChange),
  }
}

function summaryText(p: ProfileData, t: Targets): string {
  const weightDiff = p.goalWeight - p.weight
  const sign = t.surplusPerDay >= 0 ? '+' : ''
  const label = t.surplusPerDay >= 0 ? 'surplus' : 'deficit'
  const calText = `${sign}${t.surplusPerDay} kcal/day ${label}`

  if (Math.abs(weightDiff) < 0.05) {
    return `Recomp ${p.weight}kg  (${p.bodyFat}→${p.goalBodyFat}% BF)  →  ${calText}`
  }
  const dir = weightDiff > 0 ? 'Gain' : 'Lose'
  return `${dir} ${Math.abs(weightDiff).toFixed(1)}kg in ${p.timeframe} months  →  ${calText}`
}

function bfLabel(bf: number) {
  if (bf < 10) return 'Very Lean'
  if (bf < 15) return 'Athletic'
  if (bf < 20) return 'Fit'
  if (bf < 25) return 'Average'
  if (bf < 30) return 'Above Avg'
  return 'High'
}

export default function Profile({ initial, profileName, profileAvatar, onSave, onUpdateIdentity, onClose, currentGroupCode, onJoinGroup, onCreateGroup }: Props) {
  const [form, setForm] = useState<ProfileData>(initial ?? DEFAULT_FORM)

  // Identity editing (name + avatar)
  const [editName,   setEditName]   = useState(profileName ?? '')
  const [editAvatar, setEditAvatar] = useState<string | null>(profileAvatar ?? null)
  const fileRef = useRef<HTMLInputElement>(null)

  function handleAvatarFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = ev => {
      const newAvatar = ev.target?.result as string
      setEditAvatar(newAvatar)
      onUpdateIdentity?.(editName, newAvatar)
    }
    reader.readAsDataURL(file)
  }

  function handleNameBlur() {
    if (editName.trim() && editName !== profileName) {
      onUpdateIdentity?.(editName.trim(), editAvatar)
    }
  }
  const t = calc(form)

  // Group section state
  type GroupTab = 'join' | 'create'
  const [groupTab,     setGroupTab]     = useState<GroupTab>('join')
  const [groupCode,    setGroupCode]    = useState('')
  const [groupName,    setGroupName]    = useState('')
  const [groupLoading, setGroupLoading] = useState(false)
  const [groupError,   setGroupError]   = useState('')
  const [groupSuccess, setGroupSuccess] = useState(false)
  const [createdCode,  setCreatedCode]  = useState('')

  async function handleJoinGroup() {
    if (!onJoinGroup || groupCode.trim().length < 6) {
      setGroupError('Enter the full 6-character code.')
      return
    }
    setGroupLoading(true)
    setGroupError('')
    const err = await onJoinGroup(groupCode.trim())
    setGroupLoading(false)
    if (err) { setGroupError(err); return }
    setGroupSuccess(true)
  }

  async function handleCreateGroup() {
    if (!onCreateGroup) return
    setGroupLoading(true)
    setGroupError('')
    const result = await onCreateGroup(groupName.trim())
    setGroupLoading(false)
    if (!result) { setGroupError('Could not create group. Check your connection.'); return }
    setCreatedCode(result.code)
    setGroupSuccess(true)
  }

  function set<K extends keyof ProfileData>(key: K, value: ProfileData[K]) {
    setForm(prev => ({ ...prev, [key]: value }))
  }

  function onChange(key: keyof ProfileData) {
    return (e: React.ChangeEvent<HTMLInputElement>) =>
      set(key, Number(e.target.value) as ProfileData[typeof key])
  }

  function onBlur(key: keyof ProfileData, min: number, max: number) {
    return () => {
      const v = form[key] as number
      set(key, Math.min(max, Math.max(min, isNaN(v) || v === 0 ? min : v)) as ProfileData[typeof key])
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    onSave(form)
    onClose()
  }

  const macroTotal = t.protein * 4 + t.carbs * 4 + t.fat * 9 || 1
  const pPct = Math.round((t.protein * 4 / macroTotal) * 100)
  const cPct = Math.round((t.carbs * 4 / macroTotal) * 100)
  const fPct = 100 - pPct - cPct

  return (
    <div className={styles.overlay} onClick={onClose}>
      <form className={styles.modal} onClick={e => e.stopPropagation()} onSubmit={handleSubmit}>

        <div className={styles.modalHeader}>
          <h2 className={styles.modalTitle}>My Profile</h2>
          <button type="button" onClick={onClose} className={styles.closeBtn}><X size={20} /></button>
        </div>

        <div className={styles.body}>

          {/* ── LEFT: inputs ─────────────────────────── */}
          <div className={styles.left}>

            {/* Identity — name + avatar */}
            {onUpdateIdentity && (
              <div className={styles.identityRow}>
                <button type="button" className={styles.avatarEdit} onClick={() => fileRef.current?.click()}>
                  {editAvatar
                    ? <img src={editAvatar} alt="avatar" className={styles.avatarEditImg} />
                    : <span className={styles.avatarEditInitial}>{editName[0]?.toUpperCase() || '?'}</span>
                  }
                  <div className={styles.avatarEditOverlay}><Camera size={14} /></div>
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarFile}
                  style={{ display: 'none' }}
                />
                <input
                  className={styles.nameInput}
                  value={editName}
                  onChange={e => setEditName(e.target.value)}
                  onBlur={handleNameBlur}
                  maxLength={30}
                  placeholder="Your name"
                />
              </div>
            )}

            {/* About you */}
            <div>
              <p className={styles.sectionTitle}>About You</p>
              <div className={styles.fields}>
                <div className={styles.field}>
                  <label className={styles.label}>Gender</label>
                  <div className={styles.genderToggle}>
                    {(['M', 'F'] as const).map(g => (
                      <button key={g} type="button"
                        onClick={() => set('gender', g)}
                        className={form.gender === g ? styles.genderActive : styles.genderBtn}
                      >
                        {g === 'M' ? 'Male' : 'Female'}
                      </button>
                    ))}
                  </div>
                </div>
                <div className={styles.field}>
                  <label className={styles.label}>Age</label>
                  <input className={styles.input} type="number" min={10} max={100} value={form.age} onChange={onChange('age')} onBlur={onBlur('age', 10, 100)} />
                </div>
                <div className={styles.field}>
                  <label className={styles.label}>Height (cm)</label>
                  <input className={styles.input} type="number" min={100} max={250} value={form.height} onChange={onChange('height')} onBlur={onBlur('height', 100, 250)} />
                </div>
                <div className={styles.field}>
                  <label className={styles.label}>Activity Level</label>
                  <select className={styles.select} value={form.activityLevel}
                    onChange={e => set('activityLevel', e.target.value as ActivityLevel)}>
                    {ACTIVITY_OPTIONS.map(o => (
                      <option key={o.value} value={o.value}>{o.label} — {o.sub}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Current stats */}
            <div>
              <p className={styles.sectionTitle}>Current Stats</p>
              <div className={styles.fields}>
                <div className={styles.field}>
                  <label className={styles.label}>Weight (kg)</label>
                  <input className={styles.input} type="number" min={30} max={300} step={0.1} value={form.weight} onChange={onChange('weight')} onBlur={onBlur('weight', 30, 300)} />
                </div>
                <div className={styles.field}>
                  <label className={styles.label}>
                    Body Fat % <span className={styles.bfTag}>{bfLabel(form.bodyFat)}</span>
                  </label>
                  <input className={styles.input} type="number" min={3} max={60} step={0.5} value={form.bodyFat} onChange={onChange('bodyFat')} onBlur={onBlur('bodyFat', 3, 60)} />
                </div>
              </div>
              <div className={styles.bfBar}>
                <div className={styles.bfBarFill} style={{ width: `${Math.min(form.bodyFat / 50 * 100, 100)}%` }} />
              </div>
              <div className={styles.bfBarLabels}><span>3%</span><span>Lean</span><span>Athletic</span><span>Avg</span><span>50%</span></div>
            </div>

            {/* Goal */}
            <div>
              <p className={styles.sectionTitle}>Your Goal</p>
              <div className={styles.fields}>
                <div className={styles.field}>
                  <label className={styles.label}>Goal Weight (kg)</label>
                  <input className={styles.input} type="number" min={30} max={300} step={0.1} value={form.goalWeight} onChange={onChange('goalWeight')} onBlur={onBlur('goalWeight', 30, 300)} />
                </div>
                <div className={styles.field}>
                  <label className={styles.label}>
                    Goal Body Fat % <span className={styles.bfTag}>{bfLabel(form.goalBodyFat)}</span>
                  </label>
                  <input className={styles.input} type="number" min={3} max={60} step={0.5} value={form.goalBodyFat} onChange={onChange('goalBodyFat')} onBlur={onBlur('goalBodyFat', 3, 60)} />
                </div>
                <div className={styles.field}>
                  <label className={styles.label}>Timeframe (months)</label>
                  <input className={styles.input} type="number" min={1} max={36} value={form.timeframe} onChange={onChange('timeframe')} onBlur={onBlur('timeframe', 1, 36)} />
                </div>
              </div>
            </div>

            {/* Group sharing */}
            <div>
              <p className={styles.sectionTitle}>Group Sharing</p>

              {/* Show current code if already in a group */}
              {currentGroupCode && (
                <div className={styles.groupInfo}>
                  <span className={styles.groupInfoLabel}>Your group code — tap to copy</span>
                  <span
                    className={styles.groupInfoCode}
                    title="Tap to copy"
                    style={{ cursor: 'pointer' }}
                    onClick={() => navigator.clipboard.writeText(currentGroupCode)}
                  >
                    {currentGroupCode}
                  </span>
                </div>
              )}

              {/* Tab toggle: only show Join/Create when NOT already in a group */}
              {!currentGroupCode && (
                <div className={styles.groupTabs}>
                  <button
                    type="button"
                    className={groupTab === 'join' ? styles.groupTabActive : styles.groupTab}
                    onClick={() => { setGroupTab('join'); setGroupError(''); setGroupSuccess(false) }}
                  >
                    Join a Group
                  </button>
                  <button
                    type="button"
                    className={groupTab === 'create' ? styles.groupTabActive : styles.groupTab}
                    onClick={() => { setGroupTab('create'); setGroupError(''); setGroupSuccess(false) }}
                  >
                    Create a Group
                  </button>
                </div>
              )}

              {/* Join/Create tabs — hidden when already in a group */}
              {groupTab === 'join' && !currentGroupCode && (
                groupSuccess ? (
                  <p className={styles.groupSuccessMsg}>✓ Joined! Reloading…</p>
                ) : (
                  <>
                    <div className={styles.groupJoinRow}>
                      <input
                        className={`${styles.input} ${styles.groupCodeInput}`}
                        placeholder="Enter 6-char code"
                        value={groupCode}
                        onChange={e => { setGroupCode(e.target.value.toUpperCase()); setGroupError('') }}
                        onKeyDown={e => e.key === 'Enter' && handleJoinGroup()}
                        maxLength={6}
                      />
                      <button
                        type="button"
                        className={styles.groupJoinBtn}
                        onClick={handleJoinGroup}
                        disabled={groupLoading || !onJoinGroup}
                      >
                        {groupLoading ? '…' : 'Join'}
                      </button>
                    </div>
                    {groupError && <p className={styles.groupError}>{groupError}</p>}
                  </>
                )
              )}

              {/* Create tab */}
              {groupTab === 'create' && !currentGroupCode && (
                groupSuccess ? (
                  <div className={styles.groupCreated}>
                    <p className={styles.groupSuccessMsg}>✓ Group created!</p>
                    <p className={styles.groupInfoLabel} style={{ textAlign: 'center', marginBottom: 6 }}>
                      Share this code with your group:
                    </p>
                    <div className={styles.groupCreatedCode}>{createdCode}</div>
                    <p className={styles.groupError} style={{ color: '#9ca3af', marginTop: 4 }}>
                      Reloading into group mode…
                    </p>
                  </div>
                ) : (
                  <>
                    <div className={styles.groupJoinRow}>
                      <input
                        className={styles.input}
                        placeholder="Group name (optional)"
                        value={groupName}
                        onChange={e => { setGroupName(e.target.value); setGroupError('') }}
                        onKeyDown={e => e.key === 'Enter' && handleCreateGroup()}
                        maxLength={40}
                      />
                      <button
                        type="button"
                        className={styles.groupJoinBtn}
                        onClick={handleCreateGroup}
                        disabled={groupLoading || !onCreateGroup}
                      >
                        {groupLoading ? '…' : 'Create'}
                      </button>
                    </div>
                    {groupError && <p className={styles.groupError}>{groupError}</p>}
                  </>
                )
              )}
            </div>

          </div>

          {/* ── RIGHT: results ───────────────────────── */}
          <div className={styles.right}>

            <div className={styles.summaryBanner}>{summaryText(form, t)}</div>

            {/* Calorie ring */}
            <div className={styles.calorieRing}>
              <span className={styles.calorieNum}>{t.dailyCalories}</span>
              <span className={styles.calorieUnit}>kcal / day</span>
            </div>

            {/* Macro tiles */}
            <div className={styles.macroTiles}>
              <div className={styles.tileProtein}>
                <span className={styles.tileValue}>{t.protein}<span className={styles.tileUnit}>g</span></span>
                <span className={styles.tileLabel}>Protein</span>
                <span className={styles.tilePct}>{pPct}%</span>
              </div>
              <div className={styles.tileCarbs}>
                <span className={styles.tileValue}>{t.carbs}<span className={styles.tileUnit}>g</span></span>
                <span className={styles.tileLabel}>Carbs</span>
                <span className={styles.tilePct}>{cPct}%</span>
              </div>
              <div className={styles.tileFat}>
                <span className={styles.tileValue}>{t.fat}<span className={styles.tileUnit}>g</span></span>
                <span className={styles.tileLabel}>Fat</span>
                <span className={styles.tilePct}>{fPct}%</span>
              </div>
            </div>

            {/* Macro bar */}
            <div className={styles.macroBar}>
              <div style={{ width: `${pPct}%` }} className={styles.barProtein} />
              <div style={{ width: `${cPct}%` }} className={styles.barCarbs} />
              <div style={{ width: `${fPct}%` }} className={styles.barFat} />
            </div>

            {/* Breakdown */}
            <div className={styles.stats}>
              <div className={styles.statRow}>
                <span className={styles.statLabel}>BMR (base metabolism)</span>
                <span className={styles.statValue}>{t.bmr} kcal</span>
              </div>
              <div className={styles.statRow}>
                <span className={styles.statLabel}>TDEE (with activity)</span>
                <span className={styles.statValue}>{t.tdee} kcal</span>
              </div>
              <div className={styles.statRow}>
                <span className={styles.statLabel}>{t.surplusPerDay >= 0 ? 'Surplus' : 'Deficit'} / day</span>
                <span className={styles.statValue} style={{ color: t.surplusPerDay >= 0 ? '#4ade80' : '#f87171' }}>
                  {t.surplusPerDay >= 0 ? '+' : ''}{t.surplusPerDay} kcal
                </span>
              </div>
              <div className={styles.statRow}>
                <span className={styles.statLabel}>Avg weight change / week</span>
                <span className={styles.statValue} style={{ color: t.weeklyChange >= 0 ? '#4ade80' : '#f87171' }}>
                  {t.weeklyChange >= 0 ? '+' : ''}{t.weeklyChange} kg
                </span>
              </div>
              <div className={styles.statDivider} />
              <div className={styles.statRow}>
                <span className={styles.statLabel}>Lean mass  {t.currentLBM} → {t.goalLBM} kg</span>
                <span className={styles.statValue} style={{ color: t.leanChange >= 0 ? '#4ade80' : '#f87171' }}>
                  {t.leanChange >= 0 ? '+' : ''}{t.leanChange} kg
                </span>
              </div>
              <div className={styles.statRow}>
                <span className={styles.statLabel}>Fat mass  {round1(form.weight * form.bodyFat / 100)} → {round1(form.goalWeight * form.goalBodyFat / 100)} kg</span>
                <span className={styles.statValue} style={{ color: t.fatChange <= 0 ? '#4ade80' : '#f87171' }}>
                  {t.fatChange >= 0 ? '+' : ''}{t.fatChange} kg
                </span>
              </div>
            </div>

            <button type="submit" className={styles.saveBtn}>Save Profile</button>

          </div>
        </div>
      </form>
    </div>
  )
}
