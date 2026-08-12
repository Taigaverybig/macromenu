/**
 * foodLog — the real "what did I eat today" diary.
 *
 * One hook serves both "my own log" and "a coach viewing a client's log" —
 * the query shape is identical either way; supabase/coach_mode.sql's RLS
 * policies decide what's actually visible to the caller.
 */
import { useState, useEffect, useCallback } from 'react'
import { supabase } from './supabase'
import { FoodLogEntry, MealSlot } from '../types'

export const MEAL_SLOTS: MealSlot[] = ['breakfast', 'lunch', 'dinner', 'snack']

/** Formats a Date as YYYY-MM-DD using its local (not UTC) calendar date. */
function toLocalDateString(d: Date): string {
  const y   = d.getFullYear()
  const m   = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** Today's date (YYYY-MM-DD) in the caller's local timezone. */
export function todayLocalDate(): string {
  return toLocalDateString(new Date())
}

export function addDays(date: string, delta: number): string {
  const d = new Date(date + 'T00:00:00')
  d.setDate(d.getDate() + delta)
  return toLocalDateString(d)
}

function dbToEntry(row: Record<string, unknown>): FoodLogEntry {
  return {
    id:        row.id as string,
    userId:    row.user_id as string,
    logDate:   row.log_date as string,
    mealSlot:  row.meal_slot as MealSlot,
    name:      row.name as string,
    calories:  Number(row.calories) || 0,
    protein:   Number(row.protein) || 0,
    carbs:     Number(row.carbs) || 0,
    fat:       Number(row.fat) || 0,
    loggedAt:  row.logged_at as string,
  }
}

export interface MacroSums { calories: number; protein: number; carbs: number; fat: number }

const ZERO: MacroSums = { calories: 0, protein: 0, carbs: 0, fat: 0 }

export function useFoodLog(userId: string | null, date: string) {
  const [loading, setLoading] = useState(true)
  const [entries, setEntries] = useState<FoodLogEntry[]>([])

  const load = useCallback(async () => {
    if (!supabase || !userId) { setEntries([]); setLoading(false); return }
    setLoading(true)
    const { data } = await supabase
      .from('food_logs').select('*')
      .eq('user_id', userId).eq('log_date', date)
      .order('logged_at', { ascending: true })
    setEntries((data ?? []).map(dbToEntry))
    setLoading(false)
  }, [userId, date])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (!supabase || !userId) return
    const channel = supabase
      .channel(`food_log_${userId}_${date}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'food_logs', filter: `user_id=eq.${userId}` }, load)
      .subscribe()
    return () => { supabase!.removeChannel(channel) }
  }, [userId, date, load])

  const byMeal: Record<MealSlot, FoodLogEntry[]> = { breakfast: [], lunch: [], dinner: [], snack: [] }
  for (const e of entries) byMeal[e.mealSlot].push(e)

  const totals: MacroSums = entries.reduce((acc, e) => ({
    calories: acc.calories + e.calories,
    protein:  acc.protein + e.protein,
    carbs:    acc.carbs + e.carbs,
    fat:      acc.fat + e.fat,
  }), ZERO)

  async function logEntry(input: {
    mealSlot: MealSlot; name: string
    calories: number; protein: number; carbs: number; fat: number
  }) {
    if (!supabase || !userId) return
    await supabase.from('food_logs').insert({
      user_id: userId, log_date: date, meal_slot: input.mealSlot,
      name: input.name, calories: input.calories, protein: input.protein,
      carbs: input.carbs, fat: input.fat,
    })
  }

  async function deleteEntry(id: string) {
    if (!supabase) return
    const { error } = await supabase.from('food_logs').delete().eq('id', id)
    if (error) { console.error('Failed to delete food log entry:', error.message); return }
    setEntries(prev => prev.filter(e => e.id !== id))
  }

  return { loading, entries, byMeal, totals, logEntry, deleteEntry }
}

// ── Year summary — powers the calendar heatmap ──────────────────────────────

export type YearLogMap = Record<string, MacroSums>   // logDate (YYYY-MM-DD) → totals for that day

export function useYearFoodLog(userId: string | null, year: number) {
  const [loading, setLoading] = useState(true)
  const [byDate,  setByDate]  = useState<YearLogMap>({})

  const load = useCallback(async () => {
    if (!supabase || !userId) { setByDate({}); setLoading(false); return }
    setLoading(true)
    const { data, error } = await supabase
      .from('food_logs').select('log_date, calories, protein, carbs, fat')
      .eq('user_id', userId)
      .gte('log_date', `${year}-01-01`).lte('log_date', `${year}-12-31`)
    if (error) { console.error('Failed to load yearly food log:', error.message); setByDate({}); setLoading(false); return }
    const map: YearLogMap = {}
    for (const row of data ?? []) {
      const d = row.log_date as string
      const acc = map[d] ?? { calories: 0, protein: 0, carbs: 0, fat: 0 }
      acc.calories += Number(row.calories) || 0
      acc.protein  += Number(row.protein)  || 0
      acc.carbs    += Number(row.carbs)    || 0
      acc.fat      += Number(row.fat)      || 0
      map[d] = acc
    }
    setByDate(map)
    setLoading(false)
  }, [userId, year])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (!supabase || !userId) return
    const channel = supabase
      .channel(`food_log_year_${userId}_${year}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'food_logs', filter: `user_id=eq.${userId}` }, load)
      .subscribe()
    return () => { supabase!.removeChannel(channel) }
  }, [userId, year, load])

  return { loading, byDate }
}
