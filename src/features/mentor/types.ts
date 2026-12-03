export interface Attempt {
  id: string
  title: string
  score: number
  total: number
  missedWords: string[]
  createdAt: string
}

export interface StudentSummary {
  id: string
  username: string
  displayName: string
  classLevel: number
  attempts: Attempt[]
}

export interface MentorSession {
  id: string
  date: string
  minutes: number
  topic: string
  studentId: string | null
  /** 'live' sessions were saved by a Live Class when the mentor ended it: real minutes and real attendance. */
  source?: 'manual' | 'live'
  /** First names of the students who came to a live class. */
  attendees?: string[]
}

export interface NewStudent {
  displayName: string
  username: string
  classLevel: number
  pin: string
}

export interface NewSession {
  date: string
  minutes: number
  topic: string
  studentId: string | null
}

/** What the mentor screen needs. The demo keeps it in this browser; real accounts use Supabase. */
export interface MentorData {
  mentorName: string
  /** College name, if the mentor typed one at sign-up. */
  college?: string
  /** True for the in-browser demo and try-it accounts, so the PDF is watermarked. */
  demo?: boolean
  students: StudentSummary[]
  sessions: MentorSession[]
  createStudent: (input: NewStudent) => Promise<void>
  addSession: (input: NewSession) => Promise<void>
  removeSession: (id: string) => Promise<void>
}

/** Words missed most often across a student's quizzes, most frequent first. */
export function weakWords(attempts: Attempt[], limit = 6): string[] {
  const counts = new Map<string, number>()
  for (const attempt of attempts) for (const word of attempt.missedWords) counts.set(word, (counts.get(word) ?? 0) + 1)
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, limit).map(([word]) => word)
}

export function totalMinutes(sessions: MentorSession[]): number {
  return sessions.reduce((sum, session) => sum + session.minutes, 0)
}

export function verifiedMinutes(sessions: MentorSession[]): number {
  return totalMinutes(sessions.filter((session) => session.source === 'live'))
}

export function formatHours(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (!hours) return `${rest} min`
  return rest ? `${hours} h ${rest} min` : `${hours} h`
}

export const USERNAME_RULE = /^[a-z][a-z0-9]{2,15}$/
export const PIN_RULE = /^[0-9]{6}$/

export function makePin(): string {
  const values = new Uint32Array(1)
  crypto.getRandomValues(values)
  return String(100000 + (values[0] % 900000))
}
