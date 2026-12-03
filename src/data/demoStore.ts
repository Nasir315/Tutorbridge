import { useCallback, useState } from 'react'
import type { QuizOutcome } from '../features/quiz/QuizRunner'
import type { Attempt, MentorData, MentorSession, StudentSummary } from '../features/mentor/types'

/** The demo keeps everything in this browser only. Nothing is sent to a server. */
const KEY = 'tutorbridge-demo-v3'
export const DEMO_STUDENT_ID = 'demo-nasir'

interface DemoState {
  students: StudentSummary[]
  sessions: MentorSession[]
}

function daysAgo(days: number): string {
  const date = new Date(Date.now() - days * 86400000)
  return date.toISOString()
}

function seed(): DemoState {
  const attempt = (id: string, title: string, score: number, total: number, missedWords: string[], days: number): Attempt => ({
    id, title, score, total, missedWords, createdAt: daysAgo(days),
  })
  return {
    students: [
      {
        id: DEMO_STUDENT_ID, username: 'nasir7', displayName: 'Nasir', classLevel: 7,
        attempts: [
          attempt('a1', 'How Plants Make Food', 3, 5, ['stomata', 'chlorophyll'], 2),
          attempt('a2', 'The Water Cycle', 4, 5, ['condensation'], 6),
        ],
      },
      {
        id: 'demo-asha', username: 'asha8', displayName: 'Asha', classLevel: 8,
        attempts: [
          attempt('a3', 'The Salt March', 5, 5, [], 1),
          attempt('a4', 'How Plants Make Food', 4, 5, ['stomata'], 4),
        ],
      },
      {
        id: 'demo-imran', username: 'imran6', displayName: 'Imran', classLevel: 6,
        attempts: [attempt('a5', 'The Water Cycle', 2, 5, ['evaporation', 'condensation', 'precipitation'], 3)],
      },
    ],
    sessions: [
      { id: 's1', date: daysAgo(2).slice(0, 10), minutes: 60, topic: 'Plant words and photosynthesis', studentId: DEMO_STUDENT_ID },
      { id: 's2', date: daysAgo(5).slice(0, 10), minutes: 45, topic: 'Water cycle practice', studentId: 'demo-imran' },
      { id: 's3', date: daysAgo(9).slice(0, 10), minutes: 90, topic: 'Group reading session', studentId: null },
    ],
  }
}

function load(): DemoState {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return JSON.parse(raw) as DemoState
  } catch {
    // Fall back to fresh sample data.
  }
  return seed()
}

function save(state: DemoState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    // Private mode: the demo still works for this visit.
  }
}

function newId(): string {
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

export function recordDemoAttempt(outcome: QuizOutcome) {
  const state = load()
  const attempt: Attempt = { id: newId(), ...outcome, createdAt: new Date().toISOString() }
  save({
    ...state,
    students: state.students.map((student) => (student.id === DEMO_STUDENT_ID ? { ...student, attempts: [attempt, ...student.attempts] } : student)),
  })
}

/** A live class that ended in the demo: saved as a verified live class session. */
export function recordDemoLiveSession(input: { minutes: number; topic: string; studentId: string | null; attendees: string[] }) {
  const state = load()
  const session: MentorSession = {
    id: newId(), date: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10),
    minutes: input.minutes, topic: input.topic, studentId: input.studentId, source: 'live', attendees: input.attendees,
  }
  save({ ...state, sessions: [session, ...state.sessions] })
}

export function useDemoMentor(): MentorData & { reset: () => void } {
  const [state, setState] = useState<DemoState>(load)
  const update = useCallback((next: DemoState) => {
    save(next)
    setState(next)
  }, [])

  return {
    mentorName: 'Aien',
    college: 'RV College of Engineering',
    demo: true,
    students: state.students,
    sessions: [...state.sessions].sort((a, b) => b.date.localeCompare(a.date)),
    async createStudent(input) {
      if (state.students.some((student) => student.username === input.username)) throw new Error('That username is taken. Try another.')
      update({ ...state, students: [...state.students, { id: newId(), username: input.username, displayName: input.displayName, classLevel: input.classLevel, attempts: [] }] })
    },
    async addSession(input) {
      update({ ...state, sessions: [{ id: newId(), ...input }, ...state.sessions] })
    },
    async removeSession(id) {
      update({ ...state, sessions: state.sessions.filter((session) => session.id !== id) })
    },
    reset() {
      update(seed())
    },
  }
}
