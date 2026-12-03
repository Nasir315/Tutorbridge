import { useCallback, useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import type { QuizOutcome } from '../features/quiz/QuizRunner'
import type { Attempt, MentorData, MentorSession, StudentSummary } from '../features/mentor/types'
import { requireSupabase, supabase } from './supabase'

export type Role = 'student' | 'mentor'

export function roleOf(session: Session | null): Role | null {
  if (!session) return null
  return session.user.app_metadata?.role === 'student' ? 'student' : 'mentor'
}

export function useSession(): { session: Session | null; loading: boolean } {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(Boolean(supabase))
  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setLoading(false)
    })
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next))
    return () => data.subscription.unsubscribe()
  }, [])
  return { session, loading }
}

async function functionError(error: unknown): Promise<string> {
  const context = (error as { context?: Response }).context
  if (context && typeof context.json === 'function') {
    const body = await context.json().catch(() => null) as { error?: string } | null
    if (body?.error) return body.error
  }
  return 'Something went wrong. Please try again.'
}

export async function studentLogin(username: string, pin: string): Promise<void> {
  const db = requireSupabase()
  const { data, error } = await db.functions.invoke('student-login', { body: { username: username.trim().toLowerCase(), pin } })
  if (error) throw new Error(await functionError(error))
  const { error: sessionError } = await db.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token })
  if (sessionError) throw new Error('Could not log in. Please try again.')
}

export async function mentorLogin(email: string, password: string): Promise<void> {
  const { error } = await requireSupabase().auth.signInWithPassword({ email: email.trim(), password })
  if (error) throw new Error('That email or password is not right.')
}

export async function mentorSignUp(name: string, email: string, password: string, college = ''): Promise<'signed-in' | 'check-email'> {
  const db = requireSupabase()
  const { data, error } = await db.auth.signUp({ email: email.trim(), password, options: { data: { name: name.trim(), college: college.trim().slice(0, 100) } } })
  if (error) throw new Error(error.message)
  return data.session ? 'signed-in' : 'check-email'
}

/** College name typed at sign-up, if any (2 to 100 letters). */
export function collegeFromSignUp(session: Session): string | null {
  const college = String(session.user.user_metadata?.college ?? '').trim().slice(0, 100)
  return college.length >= 2 ? college : null
}

/** Student makes their own account with a Class code from their teacher. */
export async function joinWithCode(input: { code: string; displayName: string; username: string; classLevel: number; pin: string }): Promise<void> {
  const db = requireSupabase()
  const { data, error } = await db.functions.invoke('join-with-code', {
    body: { ...input, code: input.code.trim().toUpperCase(), username: input.username.trim().toLowerCase(), displayName: input.displayName.trim() },
  })
  if (error) throw new Error(await functionError(error))
  if (data?.access_token) {
    const { error: sessionError } = await db.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token })
    if (sessionError) throw new Error('Your account is ready. Please log in.')
  }
}

export async function logOut() {
  await supabase?.auth.signOut()
}

interface AttemptRow { id: string; title: string; score: number; total: number; missed_words: string[]; created_at: string }

function toAttempt(row: AttemptRow): Attempt {
  return { id: row.id, title: row.title, score: row.score, total: row.total, missedWords: row.missed_words ?? [], createdAt: row.created_at }
}

export async function saveAttempt(studentId: string, outcome: QuizOutcome): Promise<void> {
  const { error } = await requireSupabase().from('quiz_attempts').insert({
    student_id: studentId,
    title: outcome.title.slice(0, 80),
    score: outcome.score,
    total: outcome.total,
    missed_words: outcome.missedWords.slice(0, 20),
  })
  if (error) throw new Error('Your score could not be saved.')
}

export async function myAttempts(): Promise<Attempt[]> {
  const { data } = await requireSupabase().from('quiz_attempts').select('id, title, score, total, missed_words, created_at').order('created_at', { ascending: false }).limit(20)
  return (data ?? []).map(toAttempt)
}

export function useMentorData(session: Session): MentorData & { loading: boolean; error: string } {
  const [students, setStudents] = useState<StudentSummary[]>([])
  const [sessions, setSessions] = useState<MentorSession[]>([])
  const [mentorName, setMentorName] = useState<string>((session.user.user_metadata?.name as string) || 'Mentor')
  const [college, setCollege] = useState<string>(collegeFromSignUp(session) ?? '')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const db = requireSupabase()
  const mentorId = session.user.id

  const refresh = useCallback(async () => {
    const [mentorRow, studentRows, sessionRows] = await Promise.all([
      db.from('mentors').select('name, college').eq('id', mentorId).maybeSingle(),
      db.from('students').select('id, username, display_name, class_level, quiz_attempts(id, title, score, total, missed_words, created_at)').order('display_name'),
      db.from('mentor_sessions').select('id, session_date, minutes, topic, student_id, source, session_attendance(students(display_name))').order('session_date', { ascending: false }),
    ])
    if (!mentorRow.data) {
      // First login after sign-up: make the mentor row.
      await db.from('mentors').insert({ id: mentorId, name: mentorName, college: collegeFromSignUp(session) })
    } else {
      setMentorName(mentorRow.data.name)
      if (mentorRow.data.college) setCollege(mentorRow.data.college)
    }
    if (studentRows.error || sessionRows.error) setError('Could not load your students. Please refresh.')
    setStudents(
      (studentRows.data ?? []).map((row) => ({
        id: row.id,
        username: row.username,
        displayName: row.display_name,
        classLevel: row.class_level,
        attempts: ((row.quiz_attempts ?? []) as AttemptRow[]).map(toAttempt).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      })),
    )
    setSessions((sessionRows.data ?? []).map((row) => ({
      id: row.id, date: row.session_date, minutes: row.minutes, topic: row.topic, studentId: row.student_id, source: row.source,
      attendees: ((row.session_attendance ?? []) as unknown as { students: { display_name: string } | null }[]).map((item) => item.students?.display_name ?? '').filter(Boolean),
    })))
    setLoading(false)
  }, [db, mentorId, mentorName, session])

  useEffect(() => {
    // Load once per mentor; later changes call refresh() themselves.
    void Promise.resolve().then(refresh)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mentorId])

  return {
    mentorName,
    college,
    demo: false,
    students,
    sessions,
    loading,
    error,
    async createStudent(input) {
      const { error: callError } = await db.functions.invoke('create-student', { body: input })
      if (callError) throw new Error(await functionError(callError))
      await refresh()
    },
    async addSession(input) {
      const { error: insertError } = await db.from('mentor_sessions').insert({
        mentor_id: mentorId, session_date: input.date, minutes: input.minutes, topic: input.topic, student_id: input.studentId,
      })
      if (insertError) throw new Error('Could not save the session.')
      await refresh()
    },
    async removeSession(id) {
      await db.from('mentor_sessions').delete().eq('id', id)
      await refresh()
    },
  }
}
