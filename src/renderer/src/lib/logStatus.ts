/**
 * Per-day status for the log calendar heatmap: how close a day's logged
 * macros came to that day's targets (from macroTargets.ts).
 */
import { MacroSums } from '../store/foodLog'
import { MacroTargets } from './macroTargets'

export type DayStatus = 'gray' | 'green' | 'yellow' | 'none'

const BAND = 0.10

export function getDayStatus(sums: MacroSums | undefined, targets: MacroTargets | null): DayStatus {
  if (!targets) return 'none'
  if (!sums || (sums.calories === 0 && sums.protein === 0 && sums.carbs === 0 && sums.fat === 0)) return 'gray'

  const ratios = [
    sums.calories / targets.dailyCalories,
    sums.protein  / targets.protein,
    sums.carbs    / targets.carbs,
    sums.fat      / targets.fat,
  ]

  if (ratios.some(r => r > 1 + BAND)) return 'yellow'
  if (ratios.every(r => r >= 1 - BAND && r <= 1 + BAND)) return 'green'
  return 'gray'
}
