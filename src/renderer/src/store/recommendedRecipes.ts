/**
 * Recommended recipes — powered by Spoonacular API.
 *
 * Fetches 10 recipes per category (Breakfast, Lunch, Dinner, Snack, Dessert, Drink)
 * plus 10 each for High Protein, High Carbs, and High Fat.
 *
 * Results are cached in localStorage for 24 hours so we only spend
 * ~12 Spoonacular points per day (well within the 50 point free tier).
 *
 * Recommended recipes are identified by creatorId === '__recommended__'.
 * They show the app logo in the UI instead of a user avatar,
 * and cannot be edited or deleted.
 */
import { useState, useEffect } from 'react'
import { Recipe, Ingredient, Category } from '../types'

// ── Config ────────────────────────────────────────────────────────────────────

const IS_ELECTRON    = /Electron/.test(navigator.userAgent)
const API_BASE       = import.meta.env.DEV ? 'http://localhost:3030' : ''
// In web mode the key is in the bundle — same pattern as the USDA key
const WEB_KEY        = import.meta.env.VITE_SPOONACULAR_KEY || ''
const SPOONACULAR_BASE = 'https://api.spoonacular.com/recipes'

const CACHE_KEY  = 'macromenu_recommended_v4'
const CACHE_TTL  = 7 * 24 * 60 * 60 * 1000   // 7 days in ms

// ── Spoonacular types (only the fields we use) ────────────────────────────────

interface SIngredient {
  id: number
  name: string
  nameClean?: string
  amount: number
  unit: string
  measures?: { metric: { amount: number; unitShort: string } }
}

interface SStep { step: string }

interface SNutrient { name: string; amount: number }

interface SRecipe {
  id: number
  title: string
  image?: string
  servings: number
  dishTypes: string[]
  extendedIngredients: SIngredient[]
  analyzedInstructions: { steps: SStep[] }[]
  instructions?: string
  nutrition: { nutrients: SNutrient[] }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Pick the best Category from Spoonacular's dishTypes array. */
function mapCategory(dishTypes: string[] = [], fallback: Category): Category {
  const t = dishTypes.map(d => d.toLowerCase())
  if (t.includes('breakfast'))                             return 'Breakfast'
  if (t.includes('lunch'))                                 return 'Lunch'
  if (t.includes('main course') || t.includes('dinner'))  return 'Dinner'
  if (t.includes('dessert'))                               return 'Dessert'
  if (t.includes('beverage') || t.includes('drink'))      return 'Drink'
  if (t.includes('snack') || t.includes('appetizer'))     return 'Snack'
  return fallback
}

/** Get a specific nutrient value (case-insensitive). */
function getN(nutrients: SNutrient[], name: string): number {
  return nutrients.find(n => n.name.toLowerCase() === name.toLowerCase())?.amount ?? 0
}

/** Convert a Spoonacular recipe into our Recipe format. */
function toRecipe(s: SRecipe, fallbackCategory: Category): Recipe {
  // Build step-by-step preparation text from analyzedInstructions
  let description = ''
  if (s.analyzedInstructions?.[0]?.steps?.length > 0) {
    description = s.analyzedInstructions[0].steps
      .map((step, i) => `${i + 1}. ${step.step}`)
      .join('\n\n')
  } else if (s.instructions) {
    // Strip any HTML tags that Spoonacular sometimes includes
    description = s.instructions.replace(/<[^>]+>/g, '').trim()
  }

  // Convert each ingredient, using metric grams where available
  const ingredients: Ingredient[] = (s.extendedIngredients ?? []).map(ing => {
    const metricAmount = ing.measures?.metric?.amount ?? ing.amount
    const metricUnit   = ing.measures?.metric?.unitShort ?? ing.unit
    return {
      id:       crypto.randomUUID(),
      name:     ing.nameClean ?? ing.name,
      amount:   Math.round(metricAmount * 10) / 10,  // one decimal place
      unit:     metricUnit || 'g',
      // Per-ingredient macros are 0; the recipe totals come from Spoonacular's
      // nutrition data and are stored directly on the recipe object below.
      calories: 0,
      protein:  0,
      carbs:    0,
      fat:      0,
    }
  })

  const nutrients = s.nutrition?.nutrients ?? []

  return {
    id:            `rec_${s.id}`,
    name:          s.title,
    description,
    image:         s.image ?? null,
    category:      mapCategory(s.dishTypes, fallbackCategory),
    servings:      s.servings ?? 1,
    ingredients,
    totalCalories: Math.round(getN(nutrients, 'calories')),
    totalProtein:  Math.round(getN(nutrients, 'protein')),
    totalCarbs:    Math.round(getN(nutrients, 'carbohydrates')),
    totalFat:      Math.round(getN(nutrients, 'fat')),
    // Marks this recipe as a MacroMenu recommendation (not user-created)
    creatorId:     '__recommended__',
    creatorName:   'MacroMenu',
    creatorAvatar: null,
    createdAt:     new Date().toISOString(),
  }
}

// ── API fetch ─────────────────────────────────────────────────────────────────

/** Fetch one page of recipes from Spoonacular (or its Electron proxy). */
async function fetchPage(
  params: Record<string, string | number>,
  fallbackCategory: Category,
): Promise<Recipe[]> {
  const qs = new URLSearchParams({
    number:               '10',
    addRecipeInformation: 'true',
    addRecipeNutrition:   'true',
    fillIngredients:      'true',   // ensures extendedIngredients is populated for every result
    instructionsRequired: 'true',   // only return recipes that have step-by-step instructions
    ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])),
  })

  let results: SRecipe[] = []

  if (IS_ELECTRON) {
    // Electron: key stays server-side (see main/index.ts proxy)
    const res = await fetch(`${API_BASE}/api/spoonacular-search?${qs}`)
    if (!res.ok) return []
    const data = await res.json()
    results = data.results ?? []
  } else {
    if (!WEB_KEY) return []
    qs.set('apiKey', WEB_KEY)
    const res = await fetch(`${SPOONACULAR_BASE}/complexSearch?${qs}`)
    if (!res.ok) return []
    const data = await res.json()
    results = data.results ?? []
  }

  return results.map(r => toRecipe(r, fallbackCategory))
}

/** Fetch all categories and macro types in parallel, then deduplicate. */
async function fetchAll(): Promise<Recipe[]> {
  // Each tuple: [Spoonacular params, fallback category if dishTypes doesn't match]
  const searches: [Record<string, string | number>, Category][] = [
    [{ type: 'breakfast'  },                          'Breakfast'],
    [{ type: 'lunch'      },                          'Lunch'    ],
    [{ type: 'main course'},                          'Dinner'   ],
    [{ type: 'snack'      },                          'Snack'    ],
    [{ type: 'dessert'    },                          'Dessert'  ],
    [{ type: 'beverage'   },                          'Drink'    ],
    // Macro-focused batches (no type filter so we get diverse results)
    [{ minProtein: 25, sortDirection: 'desc', sort: 'protein' }, 'Dinner'],
    [{ minCarbs:   55, maxFat: 15,            sort: 'carbohydrates' },      'Dinner'],
    [{ minFat:     20, minCalories: 350,      sort: 'fat'     },            'Dinner'],
  ]

  const batches = await Promise.all(
    searches.map(([params, cat]) => fetchPage(params, cat))
  )

  // Remove duplicates (a recipe can appear in multiple searches)
  const seen = new Set<string>()
  return batches.flat().filter(r => {
    if (seen.has(r.id)) return false
    seen.add(r.id)
    return true
  })
}

// ── Public hook ───────────────────────────────────────────────────────────────

export function useRecommendedRecipes() {
  const [recipes, setRecipes] = useState<Recipe[]>([])
  const [loading, setLoading] = useState(false)
  const [error,   setError  ] = useState('')

  useEffect(() => {
    // Try the 24-hour cache first
    try {
      const raw = localStorage.getItem(CACHE_KEY)
      if (raw) {
        const { recipes: cached, cachedAt } = JSON.parse(raw) as { recipes: Recipe[]; cachedAt: number }
        if (Date.now() - cachedAt < CACHE_TTL) {
          setRecipes(cached)
          return   // Cache is still fresh — skip the API call
        }
      }
    } catch { /* malformed cache — ignore and refetch */ }

    // Cache is missing or expired — fetch from Spoonacular
    if (!WEB_KEY && !IS_ELECTRON) {
      setError('Add VITE_SPOONACULAR_KEY to your .env to enable recommended recipes.')
      return
    }

    setLoading(true)
    fetchAll()
      .then(fresh => {
        setRecipes(fresh)
        localStorage.setItem(CACHE_KEY, JSON.stringify({ recipes: fresh, cachedAt: Date.now() }))
        setLoading(false)
      })
      .catch(() => {
        setError('Could not load recommended recipes. Check your Spoonacular API key.')
        setLoading(false)
      })
  }, [])

  return { recipes, loading, error }
}
