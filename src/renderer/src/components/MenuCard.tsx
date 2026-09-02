import React from 'react'
import { Recipe } from '../types'
import { Saver } from '../store/savedRecipes'
import { Pencil, Trash2, Flame, Plus, Minus, Heart, UtensilsCrossed, Bookmark, Dumbbell, Send, Clock } from 'lucide-react'
import { formatDuration } from '../lib/duration'
import styles from './MenuCard.module.css'

interface Props {
  recipe: Recipe
  onView: (recipe: Recipe) => void
  onEdit: (recipe: Recipe) => void
  onDelete: (id: string) => void
  onAdd: (recipe: Recipe) => void
  onRemoveOne: (id: string) => void
  trayCount: number
  isFavorite?: boolean
  onToggleFavorite?: () => void
  isSaved?: boolean
  onSave?: () => void
  onUnsave?: () => void
  savers?: Saver[]
  recipeSource?: string
  /** Coach accounts viewing their own recipes, with ≥1 linked client, can push a copy to one of them. */
  canSendToClient?: boolean
  onSendToClient?: (recipe: Recipe) => void
}

function dominantMacro(r: Recipe) {
  const p = r.totalProtein * 4
  const c = r.totalCarbs * 4
  const f = r.totalFat * 9
  if (p >= c && p >= f) return 'Protein'
  if (c >= f) return 'Carbs'
  return 'Fat'
}

const MACRO_BADGE: Record<string, string> = {
  Protein: styles.badgeProtein,
  Carbs:   styles.badgeCarbs,
  Fat:     styles.badgeFat,
}

const CATEGORY_COLORS: Record<string, string> = {
  Breakfast: 'bg-amber-500',
  Lunch:     'bg-green-600',
  Dinner:    'bg-blue-600',
  Snack:     'bg-purple-600',
  Dessert:   'bg-pink-600',
  Drink:     'bg-cyan-600',
}

export default function MenuCard({ recipe, onView, onEdit, onDelete, onAdd, onRemoveOne, trayCount, isFavorite, onToggleFavorite, isSaved, onSave, onUnsave, savers, recipeSource, canSendToClient, onSendToClient }: Props) {
  const inTray        = trayCount > 0
  const cardClass     = inTray ? styles.cardInTray : styles.card
  const macro         = dominantMacro(recipe)
  const isRecommended = recipe.creatorId === '__recommended__'
  const isFromCoach   = recipe.creatorId === '__coach__'

  return (
    <div className={cardClass} onClick={() => onView(recipe)}>

      <div className={styles.imgPanel}>
        {recipe.image ? (
          <img src={recipe.image} alt={recipe.name} className={styles.img} />
        ) : (
          <div className={styles.imgPlaceholder}>
            <span className="text-5xl select-none">🍽️</span>
          </div>
        )}
        <span className={`${styles.categoryBadge} ${CATEGORY_COLORS[recipe.category] ?? 'bg-gray-600'}`}>
          {recipe.category}
        </span>
        {/* Savers stack — shown in saved view (multiple overlapping avatars) */}
        {recipeSource === 'saved' && savers && savers.length > 0 ? (
          <div className={styles.saversStack}>
            {savers.slice(0, 3).map((s, i) => (
              <div key={s.id} className={styles.saverAvatar} style={{ right: `${6 + i * 18}px` }} title={s.name}>
                {s.avatar
                  ? <img src={s.avatar} alt={s.name} className={styles.creatorAvatarImg} />
                  : <span className={styles.creatorAvatarInitial}>{s.name[0]?.toUpperCase()}</span>
                }
              </div>
            ))}
          </div>
        ) : isRecommended ? (
          /* App logo badge for MacroMenu-curated recipes */
          <div className={styles.appBadge} title="MacroMenu Recommended">
            <UtensilsCrossed size={12} />
          </div>
        ) : isFromCoach ? (
          /* Distinguishes a recipe pushed to you by your coach */
          <div className={styles.coachCardBadge} title={recipe.creatorName ? `Sent by ${recipe.creatorName}` : 'Coach recipe'}>
            <Dumbbell size={12} />
          </div>
        ) : (recipe.creatorAvatar || recipe.creatorName) ? (
          /* Creator avatar — shown in group mode */
          <div className={styles.creatorAvatar} title={recipe.creatorName ? `By ${recipe.creatorName}` : ''}>
            {recipe.creatorAvatar
              ? <img src={recipe.creatorAvatar} alt={recipe.creatorName ?? ''} className={styles.creatorAvatarImg} />
              : <span className={styles.creatorAvatarInitial}>{recipe.creatorName?.[0]?.toUpperCase() ?? '?'}</span>
            }
          </div>
        ) : null}
      </div>

      <div className={styles.info}>
        <div className={styles.topRow}>
          <div className={styles.titleWrap}>
            <h3 className={styles.title}>{recipe.name}</h3>
            <span className={`${styles.macroBadge} ${MACRO_BADGE[macro]}`}>
              High {macro}
            </span>
          </div>
          <div className={styles.actions}>
            {onToggleFavorite && (
              <button
                onClick={e => { e.stopPropagation(); onToggleFavorite() }}
                className={isFavorite ? styles.favBtnActive : styles.favBtn}
                title={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
              >
                <Heart size={12} />
              </button>
            )}
            {(isRecommended || isFromCoach || recipeSource === 'saved') && onSave && (
              <button
                onClick={e => { e.stopPropagation(); isSaved ? onUnsave?.() : onSave?.() }}
                className={isSaved ? styles.saveBtnActive : styles.saveBtn}
                title={isSaved ? 'Remove from saved' : 'Save recipe'}
              >
                <Bookmark size={12} />
              </button>
            )}
            {canSendToClient && onSendToClient && (
              <button
                onClick={e => { e.stopPropagation(); onSendToClient(recipe) }}
                className={styles.sendBtn}
                title="Send to client"
              >
                <Send size={12} />
              </button>
            )}
            {/* Recommended and coach-sent recipes belong to someone else — view/save only */}
            {!isRecommended && !isFromCoach && (
              <>
                <button
                  onClick={e => { e.stopPropagation(); onEdit(recipe) }}
                  className={styles.editBtn}
                  title="Edit"
                >
                  <Pencil size={12} />
                </button>
                <button
                  onClick={e => { e.stopPropagation(); onDelete(recipe.id) }}
                  className={styles.deleteBtn}
                  title="Delete"
                >
                  <Trash2 size={12} />
                </button>
              </>
            )}
          </div>
        </div>

        <div className={styles.bottomGroup}>
          {recipe.totalTimeMinutes != null && (
            <div className={styles.timeRow}>
              <Clock size={11} />
              {formatDuration(recipe.totalTimeMinutes)}
            </div>
          )}

          <div className={styles.bottomRow}>
            <div className={styles.macros}>
              <div className={styles.calories}>
                <Flame size={12} className="text-orange-400" />
                <span className={styles.calValue}>{Math.round(recipe.totalCalories)}</span>
                <span className={styles.calUnit}>kcal</span>
              </div>
              <div className={styles.macroNums}>
                <span className="text-blue-400 font-semibold">{Math.round(recipe.totalProtein)}<span className="text-gray-600 font-normal">g P</span></span>
                <span className="text-yellow-400 font-semibold">{Math.round(recipe.totalCarbs)}<span className="text-gray-600 font-normal">g C</span></span>
                <span className="text-orange-400 font-semibold">{Math.round(recipe.totalFat)}<span className="text-gray-600 font-normal">g F</span></span>
              </div>
              {recipe.servings > 1 && (
                <span className={styles.perServing}>/ serving</span>
              )}
            </div>

            {inTray ? (
              <div className={styles.qtyControls} onClick={e => e.stopPropagation()}>
                <button onClick={() => onRemoveOne(recipe.id)} className={styles.qtyBtn}>
                  <Minus size={13} />
                </button>
                <span className={styles.qtyNum}>{trayCount}</span>
                <button onClick={() => onAdd(recipe)} className={styles.qtyBtn}>
                  <Plus size={13} />
                </button>
              </div>
            ) : (
              <button
                onClick={e => { e.stopPropagation(); onAdd(recipe) }}
                className={styles.addBtn}
              >
                <Plus size={13} />
                Add
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
