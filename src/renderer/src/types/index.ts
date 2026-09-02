export interface Ingredient {
  id: string
  name: string
  amount: number
  unit: string
  calories: number
  protein: number
  carbs: number
  fat: number
}

export interface Recipe {
  id: string
  name: string
  description: string
  image: string | null
  category: string
  servings: number
  ingredients: Ingredient[]
  // Computed totals (per serving)
  totalCalories: number
  totalProtein: number
  totalCarbs: number
  totalFat: number
  createdAt: string
  // Group mode: who created this recipe (denormalized for fast display)
  creatorId?: string
  creatorName?: string
  creatorAvatar?: string | null
  // Optional instructional video (e.g. a YouTube link)
  videoUrl?: string | null
  // Estimated total time to make the dish, in minutes — includes prep
  // (e.g. chopping vegetables), not just active cook time.
  totalTimeMinutes?: number | null
}

export interface Group {
  id: string
  code: string       // 6-character invite code (e.g. "ABCD12")
  name: string
  description: string
  maxMembers: number | null   // null = unlimited
  leaderId: string
}

export type GroupRole = 'leader' | 'co_leader' | 'member'

export interface GroupMember extends UserProfile {
  role: GroupRole
  joinedAt: string
}

export interface GroupMessage {
  id: string
  groupId: string
  senderId: string
  body: string
  sentAt: string
  sharedRecipe?: Recipe | null   // optional recipe snapshot suggested into the chat
}

export interface JoinRequest {
  id: string
  groupId: string
  userId: string
  status: 'pending' | 'accepted' | 'declined' | 'cancelled'
  requestedAt: string
  resolvedAt: string | null
  // Denormalized so the UI can show who's asking without a second round-trip
  name: string
  avatar: string | null
}

export type Category = 'All' | 'Breakfast' | 'Lunch' | 'Dinner' | 'Snack' | 'Dessert' | 'Drink'

export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active'

export interface ProfileData {
  gender: 'M' | 'F'
  age: number
  height: number       // cm
  weight: number       // kg current
  bodyFat: number      // % current
  goalWeight: number   // kg
  goalBodyFat: number  // %
  timeframe: number    // months
  activityLevel: ActivityLevel
}

// 'admin' is a testing-only account type: it gets the Coach Dashboard AND the
// normal-account "link to a coach" flow at once, so one account can exercise
// every account-type-gated feature without juggling multiple test logins.
export type AccountType = 'normal' | 'coach' | 'admin'

export interface UserProfile {
  id: string
  name: string
  avatar: string | null   // base64 data URI
  profileData: ProfileData | null
  favorites: string[]     // recipe IDs
  createdAt: string
  accountType: AccountType
  coachCode: string | null   // shareable link code — only set when accountType === 'coach'
}

// ── Coach Mode ────────────────────────────────────────────────────────────────

export interface CoachLink {
  id: string
  coachId: string
  clientId: string
  linkedAt: string
}

export interface CoachLinkRequest {
  id: string
  coachId: string
  clientId: string
  status: 'pending' | 'accepted' | 'declined' | 'cancelled'
  requestedAt: string
  resolvedAt: string | null
  // Denormalized so the UI can show who's asking without a second round-trip
  name: string
  avatar: string | null
}

export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack'

export interface FoodLogEntry {
  id: string
  userId: string
  logDate: string       // YYYY-MM-DD
  mealSlot: MealSlot
  name: string
  calories: number
  protein: number
  carbs: number
  fat: number
  loggedAt: string
}

export interface CoachMessage {
  id: string
  coachId: string
  clientId: string
  senderId: string
  body: string
  sentAt: string
  readAt: string | null
  sharedRecipe?: Recipe | null   // optional recipe snapshot the coach attached to this message
}

declare global {
  interface Window {
    api: {
      pickImage: () => Promise<string | null>
    }
  }
}
