import { callerProfile, serviceClient } from '../_shared/auth.ts'
import { json, preflight } from '../_shared/http.ts'

Deno.serve(async (req) => {
  const early = preflight(req)
  if (early) return early
  const caller = await callerProfile(req)
  if (!caller || caller.role !== 'student') return json({ error: 'Students can report.' }, 403)
  const body = await req.json().catch(() => null) as { questionId?: string; curiosityId?: string } | null
  const db = serviceClient()
  await db.from('content_reports').insert({
    student_id: caller.id,
    question_id: body?.questionId ?? null,
    curiosity_id: body?.curiosityId ?? null,
  })
  await db.from('safety_alerts').insert({ student_id: caller.id, kind: 'report' })
  return json({ ok: true })
})
