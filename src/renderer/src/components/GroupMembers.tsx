/**
 * GroupMembers — modal that shows every member in the current group
 * along with their calculated daily macro targets (if they've filled in their profile).
 */
import React from 'react'
import { X } from 'lucide-react'
import { UserProfile, ProfileData, ActivityLevel } from '../types'
import styles from './GroupMembers.module.css'

interface Props {
  profiles: UserProfile[]
  activeProfileId: string | null
  onClose: () => void
}

// ── Macro calculation (mirrors the logic in Profile.tsx) ─────────────────────

const MULTIPLIERS: Record<ActivityLevel, number> = {
  sedentary:   1.2,
  light:       1.375,
  moderate:    1.55,
  active:      1.725,
  very_active: 1.9,
}

function calcTargets(p: ProfileData) {
  const bmr = p.gender === 'M'
    ? 10 * p.weight + 6.25 * p.height - 5 * p.age + 5
    : 10 * p.weight + 6.25 * p.height - 5 * p.age - 161
  const tdee = bmr * MULTIPLIERS[p.activityLevel]
  const surplusPerDay = ((p.goalWeight - p.weight) * 7700) / (p.timeframe * 30.44)
  const dailyCalories = Math.round(tdee + surplusPerDay)
  const leanMass = p.weight * (1 - p.bodyFat / 100)
  const protein  = Math.round(leanMass * 2.2)
  const fat      = Math.round((dailyCalories * 0.25) / 9)
  const carbs    = Math.max(0, Math.round((dailyCalories - protein * 4 - fat * 9) / 4))
  return { dailyCalories, protein, fat, carbs }
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function GroupMembers({ profiles, activeProfileId, onClose }: Props) {
  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.modal} onClick={e => e.stopPropagation()}>

        <div className={styles.header}>
          <h2 className={styles.title}>Group Members</h2>
          <button className={styles.closeBtn} onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        <div className={styles.list}>
          {profiles.length === 0 && (
            <p className={styles.empty}>No members yet.</p>
          )}

          {profiles.map(profile => {
            const isYou   = profile.id === activeProfileId
            const targets = profile.profileData ? calcTargets(profile.profileData) : null

            return (
              <div key={profile.id} className={styles.card}>

                {/* Avatar + name */}
                <div className={styles.cardTop}>
                  <div className={styles.avatar}>
                    {profile.avatar
                      ? <img src={profile.avatar} alt={profile.name} className={styles.avatarImg} />
                      : <span className={styles.avatarInitial}>{profile.name[0]?.toUpperCase()}</span>
                    }
                  </div>
                  <div className={styles.nameRow}>
                    <span className={styles.name}>{profile.name}</span>
                    {isYou && <span className={styles.youBadge}>You</span>}
                  </div>
                </div>

                {/* Daily targets */}
                {targets ? (
                  <div className={styles.macros}>
                    <div className={styles.macro}>
                      <span className={styles.macroVal}>{targets.dailyCalories}</span>
                      <span className={styles.macroLabel}>kcal</span>
                    </div>
                    <div className={styles.macro}>
                      <span className={`${styles.macroVal} ${styles.colorProtein}`}>{targets.protein}g</span>
                      <span className={styles.macroLabel}>Protein</span>
                    </div>
                    <div className={styles.macro}>
                      <span className={`${styles.macroVal} ${styles.colorCarbs}`}>{targets.carbs}g</span>
                      <span className={styles.macroLabel}>Carbs</span>
                    </div>
                    <div className={styles.macro}>
                      <span className={`${styles.macroVal} ${styles.colorFat}`}>{targets.fat}g</span>
                      <span className={styles.macroLabel}>Fat</span>
                    </div>
                  </div>
                ) : (
                  <p className={styles.noGoals}>No goals set yet</p>
                )}

              </div>
            )
          })}
        </div>

      </div>
    </div>
  )
}
