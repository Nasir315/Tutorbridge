import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/** Real logins only work when a Supabase project is set up. The demo never needs it. */
export const supabaseReady = Boolean(url && anonKey)
export const supabase: SupabaseClient | null = supabaseReady ? createClient(url!, anonKey!) : null

export function requireSupabase(): SupabaseClient {
  if (!supabase) throw new Error('Logins are not switched on for this site yet.')
  return supabase
}
