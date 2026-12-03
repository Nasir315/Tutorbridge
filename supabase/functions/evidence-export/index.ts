import { callerProfile, serviceClient } from '../_shared/auth.ts'
import { json, preflight } from '../_shared/http.ts'

Deno.serve(async (req) => {
  const early = preflight(req)
  if (early) return early
  const caller = await callerProfile(req)
  if (!caller || caller.role !== 'admin') return json({ error: 'Only an admin can export evidence.' }, 403)
  const db = serviceClient()
  const { data, error } = await db.from('assessments').select('chapter, kind, score, minutes, taken_at, student_id')
  if (error) return json({ error: error.message }, 400)
  const ids = [...new Set((data ?? []).map((row) => row.student_id))]
  const { data: profiles } = await db.from('profiles').select('id, research_code').in('id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000'])
  const codes = new Map((profiles ?? []).map((row) => [row.id, row.research_code]))
  const rows = (data ?? []).map((row) => ({
    research_code: codes.get(row.student_id) ?? 'unknown',
    chapter: row.chapter,
    kind: row.kind,
    score: row.score,
    minutes: row.minutes,
    taken_at: row.taken_at,
  }))
  return json({ rows })
})
