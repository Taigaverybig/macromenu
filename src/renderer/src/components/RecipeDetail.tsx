import React, { useState } from 'react'
import { Recipe } from '../types'
import { X, Flame, Pencil, ChevronDown, UtensilsCrossed, Bookmark, Play, Dumbbell, ExternalLink, Clock } from 'lucide-react'
import MacroBadge from './MacroBadge'
import { Saver } from '../store/savedRecipes'
import { toYouTubeEmbedUrl } from '../lib/youtube'
import { formatDuration } from '../lib/duration'
import styles from './RecipeDetail.module.css'

interface Props {
  recipe: Recipe
  onClose: () => void
  onEdit: (recipe: Recipe) => void
  isSaved?: boolean
  onSave?: () => void
  onUnsave?: () => void
  savers?: Saver[]
  recipeSource?: string
}

export default function RecipeDetail({ recipe, onClose, onEdit, isSaved, onSave, onUnsave, savers, recipeSource }: Props) {
  const [stepsOpen,     setStepsOpen]     = useState(false)
  const [videoOpen,     setVideoOpen]     = useState(false)
  const isRecommended = recipe.creatorId === '__recommended__'
  const isFromCoach   = recipe.creatorId === '__coach__'
  const totalWeight   = recipe.ingredients.reduce((sum, i) => sum + i.amount, 0)
  const embedUrl       = recipe.videoUrl ? toYouTubeEmbedUrl(recipe.videoUrl) : null

  const p = recipe.totalProtein * 4
  const c = recipe.totalCarbs * 4
  const f = recipe.totalFat * 9
  const macroTotal = p + c + f || 1

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.modal} onClick={e => e.stopPropagation()}>

        <div className={styles.hero}>
          {recipe.image ? (
            <img src={recipe.image} alt={recipe.name} className={styles.heroImg} />
          ) : (
            <div className={styles.heroPlaceholder}>
              <span className="text-9xl">🍽️</span>
            </div>
          )}
          <div className={styles.heroGradient} />
          <button onClick={onClose} className={styles.closeBtn}><X size={18} /></button>
          {!isRecommended && !isFromCoach && (
            <button onClick={() => { onClose(); onEdit(recipe) }} className={styles.editBtn}><Pencil size={18} /></button>
          )}
        </div>

        <div className={styles.content}>

          <div>
            <div className={styles.titleRow}>
              <h2 className={styles.recipeName}>{recipe.name}</h2>
              <span className={styles.categoryTag}>{recipe.category}</span>
              {recipe.totalTimeMinutes != null && (
                <span className={styles.timeTag}>
                  <Clock size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
                  {formatDuration(recipe.totalTimeMinutes)}
                </span>
              )}
            </div>

            {/* Creator info */}
            {isRecommended ? (
              <div className={styles.creatorRow}>
                <div className={styles.appBadge}><UtensilsCrossed size={12} /></div>
                <span className={styles.creatorLabel}>MacroMenu Recommended</span>
              </div>
            ) : recipe.creatorName ? (
              <div className={styles.creatorRow}>
                {recipe.creatorAvatar
                  ? <img src={recipe.creatorAvatar} alt={recipe.creatorName} className={styles.creatorImg} />
                  : <div className={styles.creatorInitial}>{recipe.creatorName[0]?.toUpperCase()}</div>
                }
                <span className={styles.creatorLabel}>by {recipe.creatorName}</span>
                {isFromCoach && (
                  <span className={styles.coachBadge}><Dumbbell size={11} /> Coach recipe</span>
                )}
              </div>
            ) : null}
            {/* Save banner — shown for recommended/saved recipes */}
            {(isRecommended || isFromCoach || recipeSource === 'saved') && onSave && (
              <div className={styles.saveBanner}>
                <div className={styles.saversList}>
                  {savers && savers.length > 0 ? (
                    <>
                      {savers.slice(0, 5).map(s => (
                        <div key={s.id} className={styles.saverChip} title={s.name}>
                          {s.avatar
                            ? <img src={s.avatar} alt={s.name} className={styles.saverChipImg} />
                            : <span className={styles.saverChipInitial}>{s.name[0]?.toUpperCase()}</span>
                          }
                          <span className={styles.saverChipName}>{s.name}</span>
                        </div>
                      ))}
                      {savers.length > 5 && (
                        <span className={styles.saverMore}>+{savers.length - 5} more</span>
                      )}
                    </>
                  ) : (
                    <span className={styles.saverNone}>No one has saved this yet</span>
                  )}
                </div>
                <button
                  onClick={isSaved ? onUnsave : onSave}
                  className={isSaved ? styles.savedBtn : styles.saveBtn}
                >
                  <Bookmark size={14} />
                  {isSaved ? 'Saved' : 'Save recipe'}
                </button>
              </div>
            )}
            {recipe.videoUrl && (
              <div className={styles.stepsWrap}>
                {embedUrl ? (
                  <>
                    <button
                      className={videoOpen ? styles.stepsToggleOpen : styles.stepsToggle}
                      onClick={() => setVideoOpen(o => !o)}
                    >
                      <Play size={15} />
                      {videoOpen ? 'Hide video' : 'Watch video'}
                    </button>
                    {videoOpen && (
                      <div className={styles.videoWrap}>
                        <iframe
                          src={embedUrl}
                          title={`${recipe.name} video`}
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                          allowFullScreen
                          className={styles.videoFrame}
                        />
                      </div>
                    )}
                  </>
                ) : (
                  <a href={recipe.videoUrl} target="_blank" rel="noopener noreferrer" className={styles.stepsToggle}>
                    <ExternalLink size={15} />
                    Watch video
                  </a>
                )}
              </div>
            )}
            {recipe.description && (
              <div className={styles.stepsWrap}>
                <button
                  className={stepsOpen ? styles.stepsToggleOpen : styles.stepsToggle}
                  onClick={() => setStepsOpen(o => !o)}
                >
                  <ChevronDown size={15} className={stepsOpen ? styles.chevronOpen : styles.chevron} />
                  Instructions
                </button>
                {stepsOpen && (
                  <div className={styles.stepsContent}>
                    {recipe.description.split('\n').filter(l => l.trim()).map((line, i) => (
                      <p key={i} className={styles.stepLine}>{line}</p>
                    ))}
                  </div>
                )}
              </div>
            )}
            {/* Ingredient list — shown right after instructions so you can prep while reading */}
            {recipe.ingredients.length > 0 && (
              <div className={styles.ingredientSection}>
                <h3 className={styles.ingredientTitle}>Ingredients</h3>
                <div className={styles.ingredientList}>
                  {recipe.ingredients.map(ing => {
                    const hasMacros = ing.calories + ing.protein + ing.carbs + ing.fat > 0
                    return (
                      <div key={ing.id} className={styles.ingredientRow}>
                        <div className={styles.ingredientLeft}>
                          <span className={styles.ingredientName}>{ing.name}</span>
                          {ing.amount > 0 && (
                            <span className={styles.ingredientAmount}>{ing.amount} {ing.unit}</span>
                          )}
                        </div>
                        {hasMacros && (
                          <div className={styles.ingredientMacros}>
                            <span className="text-orange-300">{ing.calories} kcal</span>
                            <span className="text-blue-300">{ing.protein}g P</span>
                            <span className="text-yellow-300">{ing.carbs}g C</span>
                            <span className="text-orange-300">{ing.fat}g F</span>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {recipe.servings > 1 && (
              <p className={styles.servingNote}>
                Macros shown per serving ({recipe.servings} total servings)
              </p>
            )}
          </div>

          <div className={styles.macroBox}>
            <div className={styles.calorieRow}>
              <Flame size={18} className="text-orange-400" />
              <span className={styles.calorieValue}>{Math.round(recipe.totalCalories)}</span>
              <span className={styles.calorieLabel}>kcal per serving</span>
            </div>
            <div className={styles.macroGrid}>
              <MacroBadge label="Protein" value={recipe.totalProtein} unit="g" color="text-blue-400"   bg="bg-blue-950/60" />
              <MacroBadge label="Carbs"   value={recipe.totalCarbs}   unit="g" color="text-yellow-400" bg="bg-yellow-950/60" />
              <MacroBadge label="Fat"     value={recipe.totalFat}     unit="g" color="text-orange-400" bg="bg-orange-950/60" />
            </div>
            <div className={styles.macroBar}>
              <div style={{ width: `${(p / macroTotal) * 100}%` }} className="bg-blue-500"   title={`Protein ${Math.round((p / macroTotal) * 100)}%`} />
              <div style={{ width: `${(c / macroTotal) * 100}%` }} className="bg-yellow-400" title={`Carbs ${Math.round((c / macroTotal) * 100)}%`} />
              <div style={{ width: `${(f / macroTotal) * 100}%` }} className="bg-orange-500" title={`Fat ${Math.round((f / macroTotal) * 100)}%`} />
            </div>
            <div className={styles.macroBarLabels}>
              <span>Protein</span><span>Carbs</span><span>Fat</span>
            </div>
          </div>

        </div>
      </div>
    </div>
  )
}
