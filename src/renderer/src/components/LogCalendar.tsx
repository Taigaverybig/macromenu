/**
 * LogCalendar — a GitHub-contributions-style yearly heatmap for the food log.
 * One square per day of the current calendar year, colored by how close that
 * day's logged macros came to the user's targets (see lib/logStatus.ts).
 * Clicking a day jumps DailyLogView to that date.
 */
import React from 'react'
import { X } from 'lucide-react'
import { ProfileData } from '../types'
import { useYearFoodLog, YearLogMap } from '../store/foodLog'
import { calcMacroTargets } from '../lib/macroTargets'
import { getDayStatus, DayStatus } from '../lib/logStatus'
import styles from './LogCalendar.module.css'

interface Props {
  userId: string
  profileData: ProfileData | null
  selectedDate: string
  onSelectDate: (date: string) => void
  onClose: () => void
}

const WEEKDAY_LABELS = ['', 'Mon', '', 'Wed', '', 'Fri', '']
const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function fmt(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** Columns of 7 (Sun→Sat), spanning the Sunday on/before Jan 1 to the Saturday on/after Dec 31.
 *  Cells outside the target year are `null` padding. */
function buildYearColumns(year: number): (string | null)[][] {
  const jan1 = new Date(year, 0, 1)
  const gridStart = new Date(year, 0, 1 - jan1.getDay())
  const dec31 = new Date(year, 11, 31)
  const gridEnd = new Date(year, 11, 31 + (6 - dec31.getDay()))

  const columns: (string | null)[][] = []
  let col: (string | null)[] = []
  const cursor = new Date(gridStart)
  while (cursor <= gridEnd) {
    col.push(cursor.getFullYear() === year ? fmt(cursor) : null)
    if (col.length === 7) { columns.push(col); col = [] }
    cursor.setDate(cursor.getDate() + 1)
  }
  if (col.length) columns.push(col)
  return columns
}

function cellClass(status: DayStatus): string {
  if (status === 'green') return styles.cellGreen
  if (status === 'yellow') return styles.cellYellow
  return styles.cellGray   // 'gray' and 'none' render identically
}

export default function LogCalendar({ userId, profileData, selectedDate, onSelectDate, onClose }: Props) {
  const year = new Date().getFullYear()
  const { byDate } = useYearFoodLog(userId, year)
  const targets = profileData ? calcMacroTargets(profileData) : null
  const today = fmt(new Date())
  const columns = buildYearColumns(year)

  const monthForCol: (string | null)[] = columns.map(col => {
    const firstOfMonth = col.find(d => d && d.slice(8, 10) === '01')
    return firstOfMonth ? MONTH_LABELS[Number(firstOfMonth.slice(5, 7)) - 1] : null
  })

  function dayTitle(date: string, sums: YearLogMap[string] | undefined): string {
    if (!sums) return `${date} — no entries logged`
    return `${date} — ${Math.round(sums.calories)} kcal, ${Math.round(sums.protein)}g P, ${Math.round(sums.carbs)}g C, ${Math.round(sums.fat)}g F`
  }

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.panel} onClick={e => e.stopPropagation()}>
        <div className={styles.header}>
          <h2 className={styles.title}>{year} Activity</h2>
          <button className={styles.closeBtn} onClick={onClose}><X size={20} /></button>
        </div>

        <div className={styles.scrollArea}>
          <div className={styles.chartRow}>
            <div className={styles.weekdayCol}>
              {WEEKDAY_LABELS.map((lbl, i) => <span key={i} className={styles.weekdayLabel}>{lbl}</span>)}
            </div>
            <div>
              <div className={styles.monthRow}>
                {monthForCol.map((m, i) => (
                  <span key={i} className={styles.monthLabel}>
                    {m && <span className={styles.monthLabelText}>{m}</span>}
                  </span>
                ))}
              </div>
              <div className={styles.grid}>
                {columns.map((col, ci) => (
                  <div key={ci} className={styles.weekCol}>
                    {col.map((d, ri) => {
                      if (!d) return <div key={ri} className={styles.cellPad} />
                      const isFuture = d > today
                      const status = isFuture ? 'gray' : getDayStatus(byDate[d], targets)
                      const isSelected = d === selectedDate
                      return (
                        <button
                          key={ri}
                          type="button"
                          className={[
                            styles.cell,
                            cellClass(status),
                            isFuture ? styles.cellFuture : '',
                            isSelected ? styles.cellSelected : '',
                          ].filter(Boolean).join(' ')}
                          disabled={isFuture}
                          title={dayTitle(d, byDate[d])}
                          onClick={() => { onSelectDate(d); onClose() }}
                        />
                      )
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className={styles.legend}>
          <span className={styles.legendItem}><span className={`${styles.legendSwatch} ${styles.cellGray}`} /> Under target</span>
          <span className={styles.legendItem}><span className={`${styles.legendSwatch} ${styles.cellGreen}`} /> Within 10% of every macro</span>
          <span className={styles.legendItem}><span className={`${styles.legendSwatch} ${styles.cellYellow}`} /> Over target</span>
        </div>
      </div>
    </div>
  )
}
