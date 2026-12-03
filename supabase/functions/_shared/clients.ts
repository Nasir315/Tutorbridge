import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'

const url = () => Deno.env.get('SUPABASE_URL') ?? ''
const options = { auth: { persistSession: false, autoRefreshToken: false } }

/** Service role client. Runs only inside Edge Functions. The key never reaches the browser. */
export function serviceClient(): SupabaseClient {
  return createClient(url(), Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', options)
}

export function anonClient(authorization?: string): SupabaseClient {
  return createClient(url(), Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
    ...options,
    global: authorization ? { headers: { Authorization: authorization } } : undefined,
  })
}
