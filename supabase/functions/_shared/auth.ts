import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'

export function serviceClient(): SupabaseClient {
  return createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

export async function callerProfile(req: Request): Promise<{ id: string; role: string; verified: boolean } | null> {
  const header = req.headers.get('Authorization')
  if (!header) return null
  const userClient = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
    global: { headers: { Authorization: header } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data, error } = await userClient.auth.getUser()
  if (error || !data.user) return null
  const { data: profile } = await serviceClient().from('profiles').select('id, role, verified').eq('id', data.user.id).single()
  return profile
}
