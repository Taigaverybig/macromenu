/**
 * Shared BMR/TDEE/macro-target calculator — Mifflin-St Jeor based.
 * Originally lived inline in Profile.tsx; extracted once a second and third
 * consumer (Daily Log, Coach Dashboard) needed the exact same numbers.
 */
import { ActivityLevel, ProfileData } from '../types'

const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, number> = {
  sedentary:   1.2,
  light:       1.375,
  moderate:    1.55,
  active:      1.725,
  very_active: 1.9,
}

export interface MacroTargets {
  bmr: number; tdee: number; dailyCalories: number
  protein: number; fat: number; carbs: number
  surplusPerDay: number; weeklyChange: number
  currentLBM: number; goalLBM: number; leanChange: number; fatChange: number
}

function round1(n: number) { return Math.round(n * 10) / 10 }

export function calcMacroTargets(p: ProfileData): MacroTargets {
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
