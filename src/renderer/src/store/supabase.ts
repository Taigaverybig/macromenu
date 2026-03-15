/**
 * Supabase client — shared singleton used by group mode.
 *
 * Returns null when VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are not set,
 * which is the case in solo mode or plain Electron builds without env vars.
 */
import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL      = import.meta.env.VITE_SUPABASE_URL      ?? ''
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY ?? ''

export const supabase =
  SUPABASE_URL && SUPABASE_ANON_KEY
    ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
    : null
