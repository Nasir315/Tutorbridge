import { useCallback, useEffect, useRef, useState } from 'react'
import type { BusFactory, Signal } from '../features/live/bus'
import type { EndSummary } from '../features/live/LiveRoom'
import type { HelpRequest, MentorClass, MentorClassesData, MyHelpRequest, StudentClass, StudentClassesData } from '../features/classes/types'
import type { Attempt, MentorData, MentorSession, StudentSummary } from '../features/mentor/types'
import type { QuizOutcome } from '../features/quiz/QuizRunner'

/**
 * Demo accounts: a first name (and class for students), saved online in the demo database for 7 days.
 * This device keeps a login token, so the student or mentor stays logged in here. On another device
 * they log in with their username and 6-digit PIN.
 */
const KEY = 'tutorbridge-demo-account-v1'

export interface DemoPerson {
  id: string
  role: 'student' | 'mentor'
  firstName: string
  classLevel: number | null
  username: string
  expiresAt: string
}

interface Stored { token: string; person: DemoPerson }

export function storedAccount(): Stored | null {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as Stored) : null
  } catch {
    return null
  }
}

function store(value: Stored | null) {
  try {
    if (value) localStorage.setItem(KEY, JSON.stringify(value))
    else localStorage.removeItem(KEY)
  } catch {
    // Private mode: the account still works until the tab closes.
  }
  window.dispatchEvent(new Event('tutorbridge-demo-account'))
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

const BUSY_MESSAGE = 'The demo is busy for a moment. Please try again.'
const RETRY_WAITS_MS = [300, 900, 2000]
/** POSTs that give the same result when sent twice, so they may be re-sent after a lost answer. */
const SAFE_TO_REPEAT = /^\/(live\/[^/]+\/(heartbeat|end)|mentor\/(answer-join|live\/start|sessions\/delete)|student\/(join-code|answer-invite|requests\/close|ask)|me\/delete|logout|login)$/

async function send<T>(method: 'GET' | 'POST', path: string, body: unknown, token?: string): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api/demo${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, 'No internet connection. Please try again.')
  }
  const data = (await response.json().catch(() => ({}))) as { error?: string }
  if (!response.ok) {
    const transient = response.status >= 500
    throw new ApiError(response.status, transient ? BUSY_MESSAGE : (data.error ?? 'Something went wrong. Please try again.'))
  }
  return data as T
}

/**
 * Calls the demo API. A short hiccup (a busy server, a dropped connection) is retried quietly up to
 * three times; only then does the person see a friendly "try again" message.
 * A 503 means the server did not do the work, so any request may be re-sent; a 500, 502, 504 or a
 * lost connection could have happened after the work, so only reads and repeat-safe calls are re-sent.
 */
export async function api<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const token = storedAccount()?.token
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await send<T>(method, path, body, token)
    } catch (error) {
      if (!(error instanceof ApiError)) throw error
      const repeatable = method === 'GET' || SAFE_TO_REPEAT.test(path)
      const retry = (error.status === 503 || (repeatable && (error.status === 0 || error.status >= 500))) && attempt < RETRY_WAITS_MS.length
      if (retry) {
        await new Promise((resolve) => setTimeout(resolve, RETRY_WAITS_MS[attempt] + Math.random() * 200))
        continue
      }
      if (error.status === 401 && token && !path.startsWith('/login')) store(null)
      throw error
    }
  }
}

export async function createDemoAccount(input: { role: 'student' | 'mentor'; firstName: string; classLevel?: number; classCode?: string }) {
  const made = await api<{ token: string; pin: string; person: DemoPerson }>('POST', '/accounts', input)
  store({ token: made.token, person: made.person })
  return made
}

export async function logInDemoAccount(username: string, pin: string) {
  const made = await api<{ token: string; person: DemoPerson }>('POST', '/login', { username, pin })
  store({ token: made.token, person: made.person })
  return made.person
}

/** Ends the login on the server. Call forgetDemoAccount after leaving the account pages. */
export async function logOutDemoAccount() {
  await api('POST', '/logout').catch(() => undefined)
}

/** Deletes the account and everything it made. Call forgetDemoAccount after leaving the account pages. */
export async function deleteDemoAccount() {
  await api('POST', '/me/delete')
}

export function forgetDemoAccount() {
  store(null)
}

/** The logged-in demo account on this device, checked with the server once. */
export function useDemoAccount(): { person: DemoPerson | null; checking: boolean } {
  const [person, setPerson] = useState<DemoPerson | null>(() => storedAccount()?.person ?? null)
  const [checking, setChecking] = useState(() => Boolean(storedAccount()))
  useEffect(() => {
    const sync = () => setPerson(storedAccount()?.person ?? null)
    window.addEventListener('tutorbridge-demo-account', sync)
    window.addEventListener('storage', sync)
    if (storedAccount()) {
      api<{ person: DemoPerson }>('GET', '/me')
        .then(({ person: fresh }) => {
          const saved = storedAccount()
          if (saved) store({ ...saved, person: fresh })
        })
        .catch(() => undefined)
        .finally(() => setChecking(false))
    }
    return () => {
      window.removeEventListener('tutorbridge-demo-account', sync)
      window.removeEventListener('storage', sync)
    }
  }, [])
  return { person, checking }
}

/** Loads data from the server and refreshes it every few seconds, so changes from other devices show up. */
function usePolled<T>(path: string, every: number): { data: T | null; error: string; refresh: () => Promise<void> } {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState('')
  const failures = useRef(0)
  const loaded = useRef(false)
  const refresh = useCallback(async () => {
    try {
      setData(await api<T>('GET', path))
      loaded.current = true
      failures.current = 0
      setError('')
    } catch (problem) {
      failures.current += 1
      // Keep showing what we have through one failed refresh; the next poll usually fixes it.
      if (!loaded.current || failures.current >= 2) setError(problem instanceof Error ? problem.message : 'Could not load. Please refresh.')
    }
  }, [path])
  useEffect(() => {
    // Load now, then again every few seconds while the page is visible.
    const first = window.setTimeout(refresh, 0)
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh()
    }, every)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(timer)
    }
  }, [refresh, every])
  return { data, error, refresh }
}

/* ---------- Students ---------- */

export async function saveDemoAttempt(outcome: QuizOutcome) {
  await api('POST', '/student/attempts', outcome)
}

export function useMyDemoAttempts(): Attempt[] {
  const { data } = usePolled<{ attempts: Attempt[] }>('/student/attempts', 30000)
  return data?.attempts ?? []
}

export function useDemoAccountStudentClasses(): StudentClassesData & { loading: boolean; error: string } {
  const { data, error, refresh } = usePolled<{ studentName: string; classLevel: number; myClasses: StudentClass[]; openClasses: StudentClass[]; myRequests: MyHelpRequest[] }>('/student/classes', 10000)
  const act = (path: string) => async (body: unknown) => {
    await api('POST', path, body)
    await refresh()
  }
  return {
    loading: !data && !error,
    error,
    studentName: data?.studentName ?? '',
    classLevel: data?.classLevel ?? 0,
    myClasses: data?.myClasses ?? [],
    openClasses: data?.openClasses ?? [],
    myRequests: data?.myRequests ?? [],
    askToJoin: (classId) => act('/student/ask')({ classId }),
    joinWithCode: (code) => act('/student/join-code')({ code }),
    answerInvite: (classId, accept) => act('/student/answer-invite')({ classId, accept }),
    postRequest: (subject) => act('/student/requests')({ subject }),
    closeRequest: (id) => act('/student/requests/close')({ id }),
  }
}

/* ---------- Mentors ---------- */

export function useDemoAccountMentorData(): MentorData & { loading: boolean; error: string } {
  const { data, error, refresh } = usePolled<{ mentorName: string; students: StudentSummary[]; sessions: MentorSession[] }>('/mentor/overview', 15000)
  return {
    loading: !data && !error,
    error,
    mentorName: data?.mentorName ?? '',
    college: '',
    demo: true,
    students: data?.students ?? [],
    sessions: data?.sessions ?? [],
    async createStudent(input) {
      await api('POST', '/mentor/students', input)
      await refresh()
    },
    async addSession(input) {
      await api('POST', '/mentor/sessions', input)
      await refresh()
    },
    async removeSession(id) {
      await api('POST', '/mentor/sessions/delete', { id })
      await refresh()
    },
  }
}

export function useDemoAccountMentorClasses(): MentorClassesData & { loading: boolean; error: string } {
  const { data, error, refresh } = usePolled<{ mentorName: string; college: string; verified: boolean; badge?: string; classes: MentorClass[]; requests: HelpRequest[] }>('/mentor/classes', 10000)
  return {
    loading: !data && !error,
    error,
    mentorName: data?.mentorName ?? '',
    college: data?.college ?? '',
    verified: data?.verified ?? true,
    badge: data?.badge,
    classes: data?.classes ?? [],
    requests: data?.requests ?? [],
    async createClass(input) {
      await api('POST', '/mentor/classes', input)
      await refresh()
    },
    async answerJoin(classId, studentId, approve) {
      await api('POST', '/mentor/answer-join', { classId, studentId, approve })
      await refresh()
    },
    async invite(classId, requestId) {
      await api('POST', '/mentor/invite', { classId, requestId })
      await refresh()
    },
    async startLive(classId) {
      const { roomId } = await api<{ roomId: string }>('POST', '/mentor/live/start', { classId })
      return roomId
    },
  }
}

/* ---------- Live classes ---------- */

export interface DemoAccountRoom {
  id: string
  title: string
  mentorId: string
  names: Map<string, string>
  ended: boolean
}

export async function loadDemoAccountRoom(roomId: string): Promise<DemoAccountRoom> {
  const room = await api<{ id: string; title: string; mentorId: string; names: [string, string][]; ended: boolean }>('GET', `/live/${roomId}`)
  return { ...room, names: new Map(room.names) }
}

export const demoRoomHeartbeat = async (roomId: string) => {
  await api('POST', `/live/${roomId}/heartbeat`)
}
export const endDemoRoom = (roomId: string) => api<EndSummary>('POST', `/live/${roomId}/end`)
export const demoRoomEnded = async (roomId: string) => (await api<{ ended: boolean }>('GET', `/live/${roomId}/signals?start=1`)).ended

/**
 * Live-class messages through the demo server: each browser posts its set-up messages and
 * checks for new ones every second while people are connecting, and every
 * 3 seconds when the room is calm (8 when the tab is in the background). That is about 25 requests
 * a minute for someone sitting in a calm class, which keeps the demo inside Netlify's free monthly credits.
 * Video and voice still go straight between the browsers.
 * The server ends the class before the mentor's "end" message could be posted, so when the server
 * says the class has ended, the bus passes on an "end" from the mentor itself.
 */
export function httpBus(roomId: string, mentorId: string): BusFactory {
  return async (onSignal) => {
    let after = (await api<{ last: number }>('GET', `/live/${roomId}/signals?start=1`)).last
    let closed = false
    let outbox: Signal[] = []
    let flushing: Promise<void> | null = null
    // Speed up for 10 seconds after a message that starts or continues a connection (hello, offer, answer, ice).
    // Routine mic/camera reminders, board text and mute do not count: those can wait for the next 3-second check.
    const SETUP = new Set(['hello', 'welcome', 'offer', 'answer', 'ice'])
    let busyUntil = Date.now() + 20_000
    const busy = () => {
      busyUntil = Date.now() + 10_000
    }
    const flush = async () => {
      while (outbox.length && !closed) {
        const batch = outbox.slice(0, 20)
        outbox = outbox.slice(20)
        await api('POST', `/live/${roomId}/signals`, { signals: batch }).catch(() => undefined)
      }
      flushing = null
    }
    const poll = async () => {
      while (!closed) {
        try {
          const result = await api<{ signals: Signal[]; last: number; ended: boolean }>('GET', `/live/${roomId}/signals?after=${after}`)
          after = result.last
          if (result.signals.some((signal) => SETUP.has(signal.type))) busy()
          for (const signal of result.signals) onSignal(signal)
          if (result.ended) {
            closed = true
            onSignal({ type: 'end', from: mentorId })
          }
        } catch {
          // Try again on the next round.
        }
        const wait = document.visibilityState !== 'visible' ? 8000 : Date.now() < busyUntil ? 1000 : 3000
        await new Promise((resolve) => setTimeout(resolve, wait))
      }
    }
    void poll()
    return {
      send: (signal) => {
        if (SETUP.has(signal.type)) busy()
        outbox.push(signal)
        flushing ??= flush()
      },
      close: () => {
        closed = true
      },
    }
  }
}
