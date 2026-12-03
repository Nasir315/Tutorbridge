import { callerProfile, serviceClient } from '../_shared/auth.ts'
import { json, preflight } from '../_shared/http.ts'

Deno.serve(async (req) => {
  const early = preflight(req)
  if (early) return early
  const caller = await callerProfile(req)
  if (!caller || caller.role !== 'admin') return json({ error: 'Only an admin can assign a mentor.' }, 403)
  const body = await req.json().catch(() => null) as { mentorId?: string; studentId?: string; active?: boolean } | null
  if (!body?.mentorId || !body.studentId) return json({ error: 'Missing people.' }, 400)
  const { error } = await serviceClient().from('mentor_assignments').upsert({
    mentor_id: body.mentorId,
    student_id: body.studentId,
    active: body.active !== false,
  })
  if (error) return json({ error: error.message }, 400)
  return json({ ok: true })
})
