import React, { useState, useRef } from 'react'
import { Recipe, Ingredient, Category } from '../types'
import { X, Plus, Trash2, ImagePlus, ChevronDown, Video, Clock } from 'lucide-react'
import { v4 as uuidv4 } from 'uuid'
import styles from './RecipeForm.module.css'

interface Props {
  initial?: Recipe | null
  onSave: (recipe: Omit<Recipe, 'id' | 'createdAt'>) => void
  onClose: () => void
}

const CATEGORIES: Category[] = ['Breakfast', 'Lunch', 'Dinner', 'Snack', 'Dessert', 'Drink']

// Detect whether we're inside the Electron desktop app or a regular browser (tablet/web)
const IS_ELECTRON = /Electron/.test(navigator.userAgent)

// In development the Express backend runs on a separate port
const API_BASE = import.meta.env.DEV ? 'http://localhost:3030' : ''

// Browser/web fallback key — only used when NOT in Electron.
// In Electron the key lives in .env on the server and is never sent here.
// In Vercel, set VITE_USDA_KEY as an environment variable in the dashboard.
const WEB_USDA_KEY = import.meta.env.VITE_USDA_KEY || 'DEMO_KEY'

/** Macros per 100 g returned by USDA FoodData Central */
interface FoodMacros {
  calPer100: number
  proteinPer100: number
  carbsPer100: number
  fatPer100: number
}

/**
 * Searches the USDA database for a food item and returns macros per 100 g.
 *
 * - In Electron: calls our backend proxy (/api/food-search) so the API key
 *   stays on the server and is never visible in the browser.
 * - In browser/web: calls USDA directly using the Vite environment variable.
 *
 * Returns null if nothing was found or the request failed.
 */
async function searchFoods(query: string): Promise<FoodMacros | null> {
  if (query.trim().length < 2) return null
  try {
    let json: any

    if (IS_ELECTRON) {
      // Electron: route through the Express proxy — key hidden from renderer
      const res = await fetch(`${API_BASE}/api/food-search?query=${encodeURIComponent(query)}`)
      json = await res.json()
    } else {
      // Browser/web: call USDA directly with the Vite env var
      const res = await fetch(
        `https://api.nal.usda.gov/fdc/v1/foods/search`
        + `?query=${encodeURIComponent(query)}&pageSize=5&api_key=${WEB_USDA_KEY}`
      )
      json = await res.json()
    }

    const food = (json?.foods ?? [])[0]
    if (!food) return null

    // Extract nutrient values by USDA nutrient ID or number
    const nutrients = food.foodNutrients ?? []
    const get = (id: number, num: string) =>
      nutrients.find((n: any) => n.nutrientId === id || n.nutrientNumber === num)?.value ?? 0

    return {
      calPer100:     get(1008, '208'), // Energy (kcal)
      proteinPer100: get(1003, '203'), // Protein
      carbsPer100:   get(1005, '205'), // Carbohydrates
      fatPer100:     get(1004, '204'), // Total fat
    }
  } catch {
    return null
  }
}

// ── Per-row search state ───────────────────────────────────────────────────────
interface IngredientRowProps {
  ing: Ingredient
  onNameChange: (id: string, name: string) => void
  onFieldChange: (id: string, fields: Partial<Ingredient>) => void
  onRemove: (id: string) => void
}

function IngredientRow({ ing, onNameChange, onFieldChange, onRemove }: IngredientRowProps) {
  const [searching, setSearching] = useState(false)
  const [notFound, setNotFound] = useState(false)
  // per-100g base values stored after a USDA fill, used to rescale on gram change
  const baseRef = useRef<FoodMacros | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout>>()

  function handleNameChange(e: React.ChangeEvent<HTMLInputElement>) {
    const val = e.target.value
    onNameChange(ing.id, val)
    baseRef.current = null
    setNotFound(false)
    clearTimeout(timerRef.current)
    if (val.trim().length < 2) { setSearching(false); return }
    setSearching(true)
    timerRef.current = setTimeout(async () => {
      const result = await searchFoods(val)
      if (result) {
        baseRef.current = result
        const scale = ing.amount / 100
        onFieldChange(ing.id, {
          calories: Math.round(result.calPer100 * scale),
          protein:  Math.round(result.proteinPer100 * scale * 10) / 10,
          carbs:    Math.round(result.carbsPer100 * scale * 10) / 10,
          fat:      Math.round(result.fatPer100 * scale * 10) / 10,
        })
        setNotFound(false)
      } else {
        setNotFound(true)
      }
      setSearching(false)
    }, 600)
  }

  function handleGramChange(e: React.ChangeEvent<HTMLInputElement>) {
    const grams = Math.max(0, Number(e.target.value) || 0)
    if (baseRef.current) {
      const scale = grams / 100
      onFieldChange(ing.id, {
        amount:   grams,
        calories: Math.round(baseRef.current.calPer100 * scale),
        protein:  Math.round(baseRef.current.proteinPer100 * scale * 10) / 10,
        carbs:    Math.round(baseRef.current.carbsPer100 * scale * 10) / 10,
        fat:      Math.round(baseRef.current.fatPer100 * scale * 10) / 10,
      })
    } else {
      onFieldChange(ing.id, { amount: grams })
    }
  }

  return (
    <div className={styles.tableRow}>
      <div className={styles.nameCell}>
        <input
          className={styles.cellInput}
          placeholder="e.g. Chicken breast"
          value={ing.name}
          onChange={handleNameChange}
          autoComplete="off"
        />
        {notFound && <span className={styles.notFound}>not found — enter manually</span>}
      </div>

      {/* Grams input */}
      <div className={styles.macroCell}>
        <input
          type="number"
          min={0}
          className={styles.cellInputCenter}
          value={ing.amount}
          onChange={handleGramChange}
        />
      </div>

      {(['calories', 'protein', 'carbs', 'fat'] as const).map(field => (
        <div key={field} className={styles.macroCell}>
          {searching ? (
            <div className={styles.macroSpinner}><span className={styles.spinner} /></div>
          ) : (
            <input
              type="number"
              min={0}
              step={0.1}
              className={styles.cellInputCenter}
              value={ing[field]}
              onChange={e => onFieldChange(ing.id, { [field]: Number(e.target.value) })}
            />
          )}
        </div>
      ))}

      <button type="button" onClick={() => onRemove(ing.id)} className={styles.removeBtn}>
        <Trash2 size={15} />
      </button>
    </div>
  )
}

// ── Helpers ───────────────────────────────────────────────────────────────────
const EMPTY_INGREDIENT = (): Ingredient => ({
  id: uuidv4(),
  name: '',
  amount: 100,
  unit: 'g',
  calories: 0,
  protein: 0,
  carbs: 0,
  fat: 0,
})

function calcTotals(ingredients: Ingredient[], servings: number) {
  const totalCalories = ingredients.reduce((s, i) => s + (i.calories || 0), 0) / servings
  const totalProtein  = ingredients.reduce((s, i) => s + (i.protein  || 0), 0) / servings
  const totalCarbs    = ingredients.reduce((s, i) => s + (i.carbs    || 0), 0) / servings
  const totalFat      = ingredients.reduce((s, i) => s + (i.fat      || 0), 0) / servings
  return { totalCalories, totalProtein, totalCarbs, totalFat }
}

// ── Main form ─────────────────────────────────────────────────────────────────
export default function RecipeForm({ initial, onSave, onClose }: Props) {
  const [name, setName]               = useState(initial?.name ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [category, setCategory]       = useState<Category>((initial?.category as Category) ?? 'Lunch')
  const [servings, setServings]       = useState(initial?.servings ?? 1)
  const [totalTime, setTotalTime]     = useState(initial?.totalTimeMinutes != null ? String(initial.totalTimeMinutes) : '')
  const [descOpen, setDescOpen]       = useState(!!(initial?.description))
  const [image, setImage]             = useState<string | null>(initial?.image ?? null)
  const [videoUrl, setVideoUrl]       = useState(initial?.videoUrl ?? '')
  const [ingredients, setIngredients] = useState<Ingredient[]>(
    initial?.ingredients?.length ? initial.ingredients : [EMPTY_INGREDIENT()]
  )

  const totals = calcTotals(ingredients, servings)

  async function handlePickImage() {
    if (window.api) {
      const data = await window.api.pickImage()
      if (data) setImage(data)
    } else {
      const input = document.createElement('input')
      input.type = 'file'
      input.accept = 'image/*'
      input.onchange = () => {
        const file = input.files?.[0]
        if (!file) return
        const reader = new FileReader()
        reader.onload = e => setImage(e.target?.result as string)
        reader.readAsDataURL(file)
      }
      input.click()
    }
  }

  function handleNameChange(id: string, name: string) {
    setIngredients(prev => prev.map(i => i.id === id ? { ...i, name } : i))
  }

  function handleFieldChange(id: string, fields: Partial<Ingredient>) {
    setIngredients(prev => prev.map(i => i.id === id ? { ...i, ...fields } : i))
  }

  function removeIngredient(id: string) {
    setIngredients(prev => prev.filter(i => i.id !== id))
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    onSave({
      name: name.trim(),
      description: description.trim(),
      category,
      servings,
      image,
      videoUrl: videoUrl.trim() || null,
      totalTimeMinutes: totalTime.trim() ? Math.max(0, parseInt(totalTime, 10)) : null,
      ingredients,
      ...calcTotals(ingredients, servings),
    })
  }

  return (
    <div className={styles.overlay} onClick={onClose}>
      <form className={styles.modal} onClick={e => e.stopPropagation()} onSubmit={handleSubmit}>

        <div className={styles.header}>
          <h2 className={styles.title}>{initial ? 'Edit Recipe' : 'New Recipe'}</h2>
          <button type="button" onClick={onClose} className={styles.closeBtn}>
            <X size={20} />
          </button>
        </div>

        <div className={styles.body}>

          {/* Image upload */}
          <div className={styles.imageUpload} onClick={handlePickImage}>
            {image ? (
              <>
                <img src={image} alt="Recipe" className={styles.imagePreview} />
                <div className={styles.imageOverlay}>
                  <ImagePlus size={28} />
                  Change photo
                </div>
              </>
            ) : (
              <div className={styles.imagePlaceholder}>
                <ImagePlus size={28} />
                <span>Click to add a photo</span>
              </div>
            )}
          </div>

          {/* Name + Category */}
          <div className={styles.row2}>
            <input
              className={styles.inputLg}
              placeholder="Recipe name *"
              value={name}
              onChange={e => setName(e.target.value)}
              required
            />
            <select
              className={styles.select}
              value={category}
              onChange={e => setCategory(e.target.value as Category)}
            >
              {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>

          {/* Description toggle + Servings */}
          <div className={styles.row3}>
            <button
              type="button"
              className={descOpen ? styles.descToggleOpen : styles.descToggle}
              onClick={() => setDescOpen(o => !o)}
            >
              <ChevronDown size={16} className={descOpen ? styles.chevronOpen : styles.chevron} />
              {descOpen ? 'Hide steps' : 'Add preparation steps'}
            </button>
            <div className={styles.servingsWrap}>
              <label className={styles.servingsLabel}>Servings</label>
              <input
                type="number"
                min={1}
                className={styles.inputCenter}
                value={servings}
                onChange={e => setServings(Math.max(1, parseInt(e.target.value) || 1))}
              />
            </div>
            <div className={styles.servingsWrap}>
              <label className={styles.servingsLabel}>
                <Clock size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
                Total time (min)
              </label>
              <input
                type="number"
                min={0}
                placeholder="e.g. 35"
                className={styles.inputCenter}
                value={totalTime}
                onChange={e => setTotalTime(e.target.value)}
              />
            </div>
          </div>

          {descOpen && (
            <textarea
              className={styles.stepsArea}
              placeholder={'1. Season the chicken...\n2. Heat pan over medium-high...\n3. Cook for 6–7 minutes each side...'}
              value={description}
              onChange={e => setDescription(e.target.value)}
              rows={6}
              autoFocus
            />
          )}

          {/* Optional instructional video */}
          <div>
            <label className={styles.servingsLabel}>
              <Video size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
              Video link (optional)
            </label>
            <input
              className={styles.input}
              type="url"
              placeholder="https://youtube.com/watch?v=..."
              value={videoUrl}
              onChange={e => setVideoUrl(e.target.value)}
            />
          </div>

          {/* Ingredients */}
          <div>
            <div className={styles.ingredientsHeader}>
              <h3 className={styles.ingredientsTitle}>Ingredients</h3>
              <button
                type="button"
                onClick={() => setIngredients(prev => [...prev, EMPTY_INGREDIENT()])}
                className={styles.addIngredientBtn}
              >
                <Plus size={15} /> Add ingredient
              </button>
            </div>

            <div className={styles.tableWrap}>
              <div className={styles.tableHeader}>
                <span>Name</span>
                <span>g</span>
                <span>kcal</span><span>Protein</span><span>Carbs</span><span>Fat</span>
                <span />
              </div>

              <div className={styles.tableRows}>
                {ingredients.map(ing => (
                  <IngredientRow
                    key={ing.id}
                    ing={ing}
                    onNameChange={handleNameChange}
                    onFieldChange={handleFieldChange}
                    onRemove={removeIngredient}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Totals preview */}
          <div className={styles.totals}>
            <span className={styles.totalsLabel}>Per serving:</span>
            <span className="text-orange-300 font-bold">{Math.round(totals.totalCalories)} kcal</span>
            <span className="text-blue-300 font-semibold">{Math.round(totals.totalProtein)}g protein</span>
            <span className="text-yellow-300 font-semibold">{Math.round(totals.totalCarbs)}g carbs</span>
            <span className="text-orange-300 font-semibold">{Math.round(totals.totalFat)}g fat</span>
          </div>

          {/* Actions */}
          <div className={styles.actions}>
            <button type="button" onClick={onClose} className={styles.cancelBtn}>Cancel</button>
            <button type="submit" className={styles.submitBtn}>
              {initial ? 'Save Changes' : 'Add Recipe'}
            </button>
          </div>

        </div>
      </form>
    </div>
  )
}
