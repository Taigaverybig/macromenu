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

export interface UserProfile {
  id: string
  name: string
  avatar: string | null   // base64 data URI
  profileData: ProfileData | null
  favorites: string[]     // recipe IDs
  createdAt: string
}

declare global {
  interface Window {
    api: {
      pickImage: () => Promise<string | null>
    }
  }
}
