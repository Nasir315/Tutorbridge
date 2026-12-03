import { callerProfile, serviceClient } from '../_shared/auth.ts'
import { json, preflight } from '../_shared/http.ts'

Deno.serve(async (req) => {
  const early = preflight(req)
  if (early) return early
  const caller = await callerProfile(req)
  if (!caller || caller.role !== 'admin') return json({ error: 'Only an admin can verify a mentor.' }, 403)
  const body = await req.json().catch(() => null) as { mentorId?: string; collegeName?: string; verified?: boolean } | null
  if (!body?.mentorId) return json({ error: 'Missing mentor.' }, 400)
  const { error } = await serviceClient().from('profiles').update({
    verified: Boolean(body.verified),
    college_name: body.collegeName ?? null,
  }).eq('id', body.mentorId).eq('role', 'mentor')
  if (error) return json({ error: error.message }, 400)
  return json({ ok: true })
})
