import { cacheKey } from '../_shared/domain/cacheKey.ts'
import { countToday, DAILY_LIMIT_DEFAULT, shouldRetake } from '../_shared/domain/limits.ts'
import { classifyInput } from '../_shared/domain/safety.ts'
import { validateQuiz } from '../_shared/domain/validateQuiz.ts'
import type { GenOptions } from '../_shared/domain/types.ts'
import { getProvider } from '../_shared/ai/registry.ts'
import { callerProfile, serviceClient } from '../_shared/auth.ts'
import { json, preflight } from '../_shared/http.ts'

Deno.serve(async (req) => {
  const early = preflight(req)
  if (early) return early
  const caller = await callerProfile(req)
  if (!caller) return json({ error: 'Sign in first.' }, 401)
  const body = await req.json().catch(() => null) as {
    text?: string
    imageBase64?: string
    studentId?: string
    classLevel?: number
    subject?: string
    language?: 'en' | 'kn'
    count?: 5 | 10
    difficulty?: 'easy' | 'medium' | 'hard'
  } | null
  if (!body) return json({ error: 'The request was empty.' }, 400)
  const studentId = body.studentId ?? caller.id
  const db = serviceClient()
  if (caller.role === 'mentor') {
    if (!caller.verified) return json({ error: 'An admin still needs to verify you.' }, 403)
    const { data: link } = await db.from('mentor_assignments').select('student_id').eq('mentor_id', caller.id).eq('student_id', studentId).eq('active', true).maybeSingle()
    if (!link) return json({ error: 'That student is not assigned to you.' }, 403)
  } else if (caller.role !== 'student' || studentId !== caller.id) {
    return json({ error: 'You cannot make this quiz.' }, 403)
  }
  const since = new Date()
  since.setUTCHours(0, 0, 0, 0)
  const { data: events } = await db.from('generation_events').select('created_at').eq('student_id', studentId).gte('created_at', since.toISOString())
  const limit = Number(Deno.env.get('GENERATION_DAILY_LIMIT') ?? DAILY_LIMIT_DEFAULT)
  if (countToday((events ?? []).map((row) => String(row.created_at)), new Date()) >= limit) {
    return json({ error: 'That is enough new quizzes for today.' }, 429)
  }
  const provider = getProvider()
  let text = body.text ?? ''
  let confidence: number | null = null
  if (body.imageBase64) {
    const bytes = Uint8Array.from(atob(body.imageBase64), (char) => char.charCodeAt(0))
    const extracted = await provider.extractText(bytes)
    text = extracted.text
    confidence = extracted.confidence
    if (shouldRetake(text, confidence)) {
      await db.from('generation_events').insert({ student_id: studentId, outcome: 'retake' })
      return json({ status: 'retake_photo', message: 'The photo is hard to read. Please take it again in brighter light.' })
    }
  }
  const safety = classifyInput(text)
  if (safety === 'self_harm') {
    await db.from('safety_alerts').insert({ student_id: studentId, kind: 'self_harm' })
    await db.from('generation_events').insert({ student_id: studentId, outcome: 'blocked' })
    return json({ status: 'self_harm', message: 'Please talk to a trusted adult. Your mentor has been asked to check on you.' })
  }
  if (safety !== 'ok') {
    await db.from('generation_events').insert({ student_id: studentId, outcome: 'blocked' })
    return json({ error: 'Those words cannot become a quiz.' }, 400)
  }
  if (shouldRetake(text, null)) {
    await db.from('generation_events').insert({ student_id: studentId, outcome: 'retake' })
    return json({ error: 'Paste a bit more of the page.' }, 400)
  }
  const options: GenOptions = {
    classLevel: body.classLevel ?? 8,
    subject: body.subject ?? 'Science',
    language: body.language ?? 'en',
    count: body.count === 10 ? 10 : 5,
    difficulty: body.difficulty ?? 'easy',
  }
  const key = await cacheKey(text, options)
  const { data: cached } = await db.from('quiz_cache').select('payload').eq('cache_key', key).maybeSingle()
  const draft = cached?.payload ?? await provider.generateQuiz(text, options)
  const checked = validateQuiz(draft, text, options.classLevel)
  if (!checked.ok) {
    await db.from('generation_events').insert({ student_id: studentId, outcome: 'dropped' })
    return json({ error: 'The questions did not match the page.' }, 422)
  }
  if (!cached) await db.from('quiz_cache').insert({ cache_key: key, payload: draft })
  const { data: subject } = await db.from('subjects').select('id').eq('name', options.subject).maybeSingle()
  const { data: source, error: sourceError } = await db.from('source_texts').insert({
    student_id: studentId,
    text,
    language: options.language,
    class_level: options.classLevel,
    subject_id: subject?.id ?? null,
    image_deleted_at: body.imageBase64 ? new Date().toISOString() : null,
    hash: key,
  }).select('id').single()
  if (sourceError || !source) return json({ error: 'The page could not be saved.' }, 500)
  const { data: quiz, error: quizError } = await db.from('quizzes').insert({
    source_text_id: source.id,
    created_by: caller.id,
    settings: options,
    pipeline: { characters: text.replace(/\s+/g, ' ').trim().length, kept: draft.questions.length, dropped: 0, cacheHit: Boolean(cached), input: body.imageBase64 ? 'scan' : caller.role === 'mentor' ? 'mentor' : 'paste' },
    review_status: 'pending',
    assigned: caller.role === 'mentor',
  }).select('id').single()
  if (quizError || !quiz) return json({ error: 'The quiz could not be saved.' }, 500)
  const rows = draft.questions.map((question, index) => ({
    quiz_id: quiz.id,
    position: index + 1,
    type: question.type,
    prompt: question.prompt,
    options: question.options,
    answer: question.answer,
    explanation: question.explanation,
    source_quote: question.source_quote,
    topic_label: question.topic,
    difficulty: question.difficulty,
  }))
  const { error: questionError } = await db.from('questions').insert(rows)
  if (questionError) return json({ error: 'A question did not match the page.' }, 422)
  await db.from('generation_events').insert({ student_id: studentId, outcome: cached ? 'cache_hit' : 'generated' })
  return json({ quizId: quiz.id, questions: draft.questions })
})
