import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { accuracy, masteryLabel, masteryPlain, effortBadges } from '../../supabase/functions/_shared/domain/mastery.ts'
import { isDue } from '../../supabase/functions/_shared/domain/reviewSchedule.ts'
import { talkingPoints } from '../../supabase/functions/_shared/domain/talkingPoints.ts'
import { CONSENT_PURPOSES, type GenOptions, type Language, type Role } from '../../supabase/functions/_shared/domain/types.ts'
import { kn, en, type MessageKey } from '../i18n/messages.ts'
import { supabase, supabaseConfigured } from '../lib/supabaseClient.ts'
import {
  IDS,
  createInitialDemo,
  makeQuiz,
  profileById,
  setLanguage,
  type DemoDb,
  type Profile,
} from './model.ts'

interface Session {
  demo: boolean
  role: Role
  userId: string
}

interface StoreValue {
  ready: boolean
  configured: boolean
  demo: boolean
  role: Role | null
  userId: string | null
  me: Profile | null
  db: DemoDb
  t: (key: MessageKey) => string
  language: Language
  error: string | null
  enterDemo: () => void
  switchDemo: (role: Role, userId: string) => void
  resetDemo: () => void
  loginStudent: (username: string, pin: string) => Promise<string | null>
  loginEmail: (email: string, password: string) => Promise<string | null>
  logout: () => Promise<void>
  chooseLanguage: (language: Language) => void
  makeQuiz: typeof makeQuiz
  applyDb: (db: DemoDb) => void
  reload: () => Promise<void>
}

const StoreContext = createContext<StoreValue | null>(null)
async function loadLive(): Promise<{ db: DemoDb; me: Profile } | null> {
  if (!supabase) return null
  const { data: userData } = await supabase.auth.getUser()
  const user = userData.user
  if (!user) return null
  const tables = await Promise.all([
    supabase.from('profiles').select('*'),
    supabase.from('guardians_children').select('*'),
    supabase.from('consents').select('*'),
    supabase.from('mentor_assignments').select('*'),
    supabase.from('source_texts').select('*'),
    supabase.from('quizzes').select('*'),
    supabase.from('questions').select('*'),
    supabase.from('attempts').select('*'),
    supabase.from('responses').select('*'),
    supabase.from('review_cards').select('*'),
    supabase.from('mentor_notes').select('*'),
    supabase.from('weekly_goals').select('*'),
    supabase.from('curiosity_questions').select('*'),
    supabase.from('assessments').select('*'),
    supabase.from('safety_alerts').select('*'),
  ])
  const failed = tables.find((result) => result.error)
  if (failed?.error) throw new Error(failed.error.message)
  const [profiles, links, consents, assignments, sources, quizzes, questions, attempts, responses, cards, notes, goals, curiosity, assessments, alerts] = tables.map((result) => result.data ?? [])
  const db: DemoDb = {
    profiles: (profiles as Record<string, unknown>[]).map((row) => ({
      id: String(row.id),
      role: row.role as Profile['role'],
      displayName: String(row.display_name),
      username: (row.username as string | null) ?? null,
      language: row.language === 'kn' ? 'kn' : 'en',
      classLevel: (row.class_level as number | null) ?? null,
      collegeName: (row.college_name as string | null) ?? null,
      verified: Boolean(row.verified),
      status: row.status as Profile['status'],
      researchCode: String(row.research_code),
    })),
    links: (links as { guardian_id: string; student_id: string }[]).map((row) => ({ guardianId: row.guardian_id, studentId: row.student_id })),
    consents: (consents as Record<string, string | null>[]).map((row) => ({
      id: String(row.id),
      guardianId: String(row.guardian_id),
      studentId: String(row.student_id),
      purpose: String(row.purpose),
      grantedAt: row.granted_at,
      withdrawnAt: row.withdrawn_at,
    })),
    assignments: (assignments as { mentor_id: string; student_id: string; active: boolean }[]).map((row) => ({
      mentorId: row.mentor_id,
      studentId: row.student_id,
      active: row.active,
    })),
    sources: (sources as Record<string, unknown>[]).map((row) => ({
      id: String(row.id),
      studentId: String(row.student_id),
      text: String(row.text),
      language: row.language === 'kn' ? 'kn' : 'en',
      classLevel: Number(row.class_level ?? 8),
      subject: 'Page',
      imageDeletedAt: (row.image_deleted_at as string | null) ?? null,
      createdAt: String(row.created_at),
    })),
    quizzes: (quizzes as Record<string, unknown>[]).map((row) => ({
      id: String(row.id),
      sourceId: String(row.source_text_id),
      createdBy: String(row.created_by ?? ''),
      settings: row.settings as GenOptions,
      pipeline: (row.pipeline as DemoDb['quizzes'][number]['pipeline']) ?? { characters: 0, kept: 0, dropped: 0, cacheHit: false, input: 'paste' },
      reviewStatus: row.review_status === 'approved' ? 'approved' : 'pending',
      assigned: Boolean(row.assigned),
      createdAt: String(row.created_at),
    })),
    questions: (questions as Record<string, unknown>[]).map((row) => ({
      id: String(row.id),
      quizId: String(row.quiz_id),
      position: Number(row.position),
      type: row.type as DemoDb['questions'][number]['type'],
      prompt: String(row.prompt),
      options: (row.options as string[]) ?? [],
      answer: String(row.answer),
      explanation: String(row.explanation),
      source_quote: String(row.source_quote),
      topic: String(row.topic_label),
      difficulty: row.difficulty as DemoDb['questions'][number]['difficulty'],
      simpler: (row.simpler_explanation as string | null) ?? null,
    })),
    attempts: (attempts as Record<string, unknown>[]).map((row) => ({
      id: String(row.id),
      quizId: String(row.quiz_id),
      studentId: String(row.student_id),
      startedAt: String(row.started_at),
      finishedAt: (row.finished_at as string | null) ?? null,
      score: row.score === null || row.score === undefined ? null : Number(row.score),
      minutes: (row.minutes as number | null) ?? null,
    })),
    responses: (responses as Record<string, unknown>[]).map((row) => ({
      id: String(row.id),
      attemptId: String(row.attempt_id),
      questionId: String(row.question_id),
      answer: String(row.answer ?? ''),
      correct: Boolean(row.correct),
      flagged: Boolean(row.flagged),
      answeredAt: String(row.answered_at),
    })),
    cards: (cards as Record<string, unknown>[]).map((row) => ({
      studentId: String(row.student_id),
      questionId: String(row.question_id),
      box: Number(row.box) as 1 | 2 | 3,
      nextReviewAt: (row.next_review_at as string | null) ?? null,
      correctStreak: Number(row.correct_streak),
      retired: Boolean(row.retired),
      flagged: Boolean(row.flagged),
    })),
    notes: (notes as Record<string, unknown>[]).map((row) => ({
      id: String(row.id),
      mentorId: String(row.mentor_id),
      studentId: String(row.student_id),
      note: String(row.note),
      createdAt: String(row.created_at),
    })),
    goals: (goals as Record<string, unknown>[]).map((row) => ({
      studentId: String(row.student_id),
      mentorId: String(row.mentor_id),
      weekStart: String(row.week_start),
      target: Number(row.target),
    })),
    curiosity: (curiosity as Record<string, unknown>[]).map((row) => ({
      id: String(row.id),
      studentId: String(row.student_id),
      question: String(row.question),
      answer: String(row.answer ?? ''),
      saved: Boolean(row.saved),
      experiment: (row.experiment as DemoDb['curiosity'][number]['experiment']) ?? null,
      createdAt: String(row.created_at),
    })),
    assessments: (assessments as Record<string, unknown>[]).map((row) => ({
      id: String(row.id),
      studentId: String(row.student_id),
      chapter: String(row.chapter),
      kind: row.kind as DemoDb['assessments'][number]['kind'],
      score: Number(row.score),
      minutes: (row.minutes as number | null) ?? null,
      takenAt: String(row.taken_at),
    })),
    alerts: (alerts as Record<string, unknown>[]).map((row) => ({
      id: String(row.id),
      studentId: String(row.student_id),
      kind: row.kind === 'self_harm' ? 'self_harm' : 'report',
      createdAt: String(row.created_at),
      seenAt: (row.seen_at as string | null) ?? null,
    })),
    events: [],
    devices: [],
    readings: [],
    sessions: [],
    certificates: [],
  }
  const me = db.profiles.find((item) => item.id === user.id) ?? null
  if (!me) return null
  return { db, me }
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [db, setDb] = useState<DemoDb>(() => createInitialDemo())
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setReady(true)
  }, [])

  const me = session ? profileById(db, session.userId) ?? null : null
  const language: Language = me?.language ?? 'en'

  const value = useMemo<StoreValue>(() => {
    const t = (key: MessageKey) => (language === 'kn' ? kn[key] : en[key])
    return {
      ready,
      configured: supabaseConfigured,
      demo: session?.demo ?? false,
      role: session?.role ?? null,
      userId: session?.userId ?? null,
      me,
      db,
      t,
      language,
      error,
      enterDemo: () => {
        setDb(createInitialDemo())
        setSession({ demo: true, role: 'student', userId: IDS.dev })
        setError(null)
      },
      switchDemo: (role, userId) => {
        if (!session?.demo) return
        setSession({ demo: true, role, userId })
      },
      resetDemo: () => {
        setDb(createInitialDemo())
        setSession({ demo: true, role: 'student', userId: IDS.dev })
      },
      loginStudent: async (username, pin) => {
        if (!supabase) return 'Demo mode has no PIN login. Use Try the demo.'
        const { data, error: fnError } = await supabase.functions.invoke('student-login', { body: { username, pin } })
        if (fnError || !data?.access_token) return data?.error ?? fnError?.message ?? 'That username or PIN is not right.'
        await supabase.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token })
        const loaded = await loadLive()
        if (!loaded) return 'No profile for that account.'
        setDb(loaded.db)
        setSession({ demo: false, role: loaded.me.role, userId: loaded.me.id })
        return null
      },
      loginEmail: async (email, password) => {
        if (!supabase) return 'Add Supabase env vars to use email login.'
        const { error: signError } = await supabase.auth.signInWithPassword({ email, password })
        if (signError) return signError.message
        const loaded = await loadLive()
        if (!loaded) return 'No profile for that account.'
        setDb(loaded.db)
        setSession({ demo: false, role: loaded.me.role, userId: loaded.me.id })
        return null
      },
      logout: async () => {
        if (session && !session.demo) await supabase?.auth.signOut()
        if (session?.demo) setDb(createInitialDemo())
        setSession(null)
      },
      chooseLanguage: (next) => {
        if (!session) return
        setDb(setLanguage(db, session.userId, next))
      },
      makeQuiz,
      applyDb: setDb,
      reload: async () => {
        if (!session || session.demo) return
        const loaded = await loadLive()
        if (loaded) setDb(loaded.db)
      },
    }
  }, [ready, session, me, db, language, error])

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function useApp(): StoreValue {
  const value = useContext(StoreContext)
  if (!value) throw new Error('useApp outside provider')
  return value
}

export function topicStats(db: DemoDb, studentId: string) {
  const attempts = new Set(db.attempts.filter((attempt) => attempt.studentId === studentId).map((attempt) => attempt.id))
  const byTopic = new Map<string, boolean[]>()
  for (const response of db.responses) {
    if (!attempts.has(response.attemptId)) continue
    const question = db.questions.find((item) => item.id === response.questionId)
    const name = question?.topic ?? 'Page'
    const list = byTopic.get(name) ?? []
    list.push(response.correct)
    byTopic.set(name, list)
  }
  return [...byTopic.entries()].map(([name, correctFlags]) => ({
    name,
    correctFlags,
    label: masteryLabel(correctFlags),
    plain: masteryPlain(correctFlags),
    accuracy: accuracy(correctFlags),
  }))
}

export function dueCards(db: DemoDb, studentId: string, now = new Date()) {
  return db.cards.filter((card) => card.studentId === studentId && isDue(card, now))
}

export function mentorLines(db: DemoDb, studentId: string) {
  const student = profileById(db, studentId)
  const topics = topicStats(db, studentId)
  const attempts = new Set(db.attempts.filter((attempt) => attempt.studentId === studentId).map((attempt) => attempt.id))
  const mistakes = db.responses
    .filter((response) => attempts.has(response.attemptId) && !response.correct)
    .slice(-3)
    .map((response) => ({
      prompt: db.questions.find((question) => question.id === response.questionId)?.prompt ?? 'a question',
      topic: db.questions.find((question) => question.id === response.questionId)?.topic ?? 'Page',
    }))
  return talkingPoints(student?.displayName ?? 'Student', topics, mistakes)
}

export function finishedThisWeek(db: DemoDb, studentId: string, now = new Date()) {
  const start = new Date(now)
  const day = start.getUTCDay()
  start.setUTCDate(start.getUTCDate() - ((day + 6) % 7))
  start.setUTCHours(0, 0, 0, 0)
  return db.attempts.filter((attempt) => attempt.studentId === studentId && attempt.finishedAt && new Date(attempt.finishedAt) >= start).length
}

export function studentBadges(db: DemoDb, studentId: string) {
  const finished = db.attempts.filter((attempt) => attempt.studentId === studentId && attempt.finishedAt).length
  const revisions = db.responses.filter((response) => {
    const attempt = db.attempts.find((item) => item.id === response.attemptId)
    return attempt?.studentId === studentId && db.cards.some((card) => card.questionId === response.questionId)
  }).length
  return effortBadges(finished, Math.min(revisions, 1))
}

export { CONSENT_PURPOSES, IDS }
