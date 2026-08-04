import React, { useState, useRef } from 'react'
import { ProfileData, ActivityLevel } from '../types'
import { calcMacroTargets, MacroTargets } from '../lib/macroTargets'
import { X, Camera } from 'lucide-react'
import styles from './Profile.module.css'

interface Props {
  initial: ProfileData | null
  profileId?: string
  profileName?: string
  profileAvatar?: string | null
  onSave: (data: ProfileData) => void
  onUpdateIdentity?: (name: string, avatar: string | null) => void
  onClose: () => void
}

const ACTIVITY_OPTIONS: { value: ActivityLevel; label: string; sub: string }[] = [
  { value: 'sedentary',   label: 'Sedentary',   sub: 'Little or no exercise' },
  { value: 'light',       label: 'Light',        sub: 'Exercise 1–3 days/week' },
  { value: 'moderate',    label: 'Moderate',     sub: 'Exercise 3–5 days/week' },
  { value: 'active',      label: 'Active',       sub: 'Exercise 6–7 days/week' },
  { value: 'very_active', label: 'Very Active',  sub: 'Twice daily / hard labor' },
]

const DEFAULT_FORM: ProfileData = {
  gender: 'M', age: 22, height: 178,
  weight: 80, bodyFat: 20,
  goalWeight: 85, goalBodyFat: 15,
  timeframe: 3, activityLevel: 'moderate',
}

function summaryText(p: ProfileData, t: MacroTargets): string {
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

function round1(n: number) { return Math.round(n * 10) / 10 }

function bfLabel(bf: number) {
  if (bf < 10) return 'Very Lean'
  if (bf < 15) return 'Athletic'
  if (bf < 20) return 'Fit'
  if (bf < 25) return 'Average'
  if (bf < 30) return 'Above Avg'
  return 'High'
}

export default function Profile({ initial, profileId, profileName, profileAvatar, onSave, onUpdateIdentity, onClose }: Props) {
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
  const t = calcMacroTargets(form)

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
                <div className={styles.identityCol}>
                  <input
                    className={styles.nameInput}
                    value={editName}
                    onChange={e => setEditName(e.target.value)}
                    onBlur={handleNameBlur}
                    maxLength={30}
                    placeholder="Your name"
                  />
                  {profileId && (
                    <span
                      className={styles.idLabel}
                      title="Tap to copy"
                      onClick={() => navigator.clipboard.writeText(profileId)}
                    >
                      ID: {profileId}
                    </span>
                  )}
                </div>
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
