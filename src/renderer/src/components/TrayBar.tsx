import React, { useState } from 'react'
import { Recipe } from '../types'
import { ShoppingBag, X, ChevronUp, ChevronDown, Flame, Trash2 } from 'lucide-react'
import styles from './TrayBar.module.css'

export interface TrayItem {
  recipe: Recipe
  quantity: number
}

interface Props {
  items: TrayItem[]
  onRemove: (id: string) => void
  onClear: () => void
}

export default function TrayBar({ items, onRemove, onClear }: Props) {
  const [expanded, setExpanded] = useState(false)

  if (items.length === 0) return null

  const totals = items.reduce(
    (acc, { recipe, quantity }) => ({
      calories: acc.calories + recipe.totalCalories * quantity,
      protein:  acc.protein  + recipe.totalProtein  * quantity,
      carbs:    acc.carbs    + recipe.totalCarbs     * quantity,
      fat:      acc.fat      + recipe.totalFat       * quantity,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 }
  )

  const totalItems = items.reduce((s, i) => s + i.quantity, 0)

  return (
    <div className={styles.bar}>

      {expanded && (
        <div className={styles.chipList}>
          {items.map(({ recipe, quantity }) => (
            <div key={recipe.id} className={styles.chip}>
              {recipe.image ? (
                <img src={recipe.image} alt={recipe.name} className={styles.chipImg} />
              ) : (
                <div className={styles.chipImgPlaceholder}>🍽️</div>
              )}
              <div className={styles.chipInfo}>
                <p className={styles.chipName}>{recipe.name}</p>
                <p className={styles.chipSub}>
                  ×{quantity} · <span className="text-orange-400">{Math.round(recipe.totalCalories * quantity)} kcal</span>
                </p>
              </div>
              <button onClick={() => onRemove(recipe.id)} className={styles.chipRemoveBtn}>
                <X size={12} />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className={styles.mainRow}>

        <button onClick={() => setExpanded(!expanded)} className={styles.toggleBtn}>
          <div className={styles.bagWrap}>
            <ShoppingBag size={22} className="text-red-500" />
            <span className={styles.badge}>{totalItems}</span>
          </div>
          <span className={styles.trayLabel}>My Tray</span>
          {expanded
            ? <ChevronDown size={15} className={styles.chevron} />
            : <ChevronUp   size={15} className={styles.chevron} />
          }
        </button>

        <div className={styles.divider} />

        <div className={styles.macros}>
          <div className={styles.calorieGroup}>
            <Flame size={14} className="text-orange-400" />
            <span className={styles.calorieValue}>{Math.round(totals.calories)}</span>
            <span className={styles.calorieUnit}>kcal</span>
          </div>
          <div className={styles.macroDivider} />
          <div className={styles.macroNums}>
            <span>
              <span className="text-blue-400 font-bold">{Math.round(totals.protein)}g</span>
              <span className="text-gray-600 ml-0.5">P</span>
            </span>
            <span>
              <span className="text-yellow-400 font-bold">{Math.round(totals.carbs)}g</span>
              <span className="text-gray-600 ml-0.5">C</span>
            </span>
            <span>
              <span className="text-orange-400 font-bold">{Math.round(totals.fat)}g</span>
              <span className="text-gray-600 ml-0.5">F</span>
            </span>
          </div>
        </div>

        <button onClick={onClear} className={styles.clearBtn}>
          <Trash2 size={12} />
          Clear
        </button>

      </div>
    </div>
  )
}
