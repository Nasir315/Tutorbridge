/**
 * The demo-account API (/api/demo/...). It runs in a Netlify Function and keeps its data in Netlify Blobs,
 * a plain key-value store that has no price of its own on the Free plan. In the tests and the local
 * server it runs on an in-memory store.
 *
 * Where the data lives (see DECISIONS.md, "Runs within free tiers"):
 *  - One "state" value holds every demo account and what it made (classes, scores, hours).
 *    A request reads it, changes it in memory and writes it back only if nobody else wrote first
 *    (compare-and-set), retrying when two people write at once.
 *  - One small value per live class holds its set-up messages, board strokes and who is in the room,
 *    so a live class never makes the main value busy.
 *
 * Demo safety:
 *  - Students give a first name and a class. Mentors give a first name. Nothing else.
 *  - Every account and everything it made is deleted 7 days after it was made. Nothing needs a timer:
 *    expired accounts are dropped the next time anyone reads or writes.
 *  - Log in with a device token (kept on the device) or a username and 6-digit PIN.
 *  - Light limits so nobody can use up the free allowance: rate limits by a hash of the IP address,
 *    a total cap on demo accounts, a cap on what one account can save, and small request sizes.
 *  - Mentors only see students who joined one of their classes, or whom they added.
 */
import { createHash, randomBytes, randomInt, scryptSync, timingSafeEqual } from 'node:crypto'
import type { BlobStore } from './blobStore'

const DAY = 86400000
export const DEMO_DAYS = 7
const SUBJECTS = ['English', 'Maths', 'Science', 'Social Science']
const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
/**
 * Light limits. Per-IP numbers allow a classroom sharing one Wi-Fi; the per-user PIN limit stops guessing.
 * The totals keep the stored data small (about 1 MB at the very most) and the demo inside the free tier.
 */
export const LIMITS = {
  accountsPerIpPerHour: 30,
  accountsPerDay: 150,
  /** Live demo accounts at one time, all kinds. Expired ones do not count. */
  maxPeople: 300,
  pinTriesPerIpPerQuarter: 20,
  pinTriesPerUserPerHour: 10,
  /** Per account. */
  attemptsPerStudent: 40,
  attemptsTotal: 2000,
  sessionsPerMentor: 60,
  classesPerMentor: 10,
  studentsPerMentor: 30,
  tokensPerPerson: 4,
  /** Biggest request body. Live-class messages may be bigger (board strokes). */
  bodyBytes: 16_000,
  signalBodyBytes: 64_000,
  /** Largest stored size of one live class's messages. */
  roomSignalBytes: 300_000,
}
export const BUSY = 'The demo is busy for a moment. Please try again.'
const SIGNAL_KEEP_MS = 3 * 60000

class Problem extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

interface PersonRow { id: string; role: 'student' | 'mentor'; firstName: string; classLevel: number | null; username: string; pinHash: string; createdBy: string | null; createdAt: string; expiresAt: string }
interface ClassRow { id: string; mentorId: string; subject: string; classLevel: number; weeklySlot: string; maxStudents: number; code: string; createdAt: string; liveRoomId: string | null }
interface MemberRow { classId: string; studentId: string; status: 'pending' | 'invited' | 'approved'; requestId: string | null; createdAt: string }
interface RequestRow { id: string; studentId: string; subject: string; classLevel: number | null; status: 'open' | 'matched' | 'closed'; createdAt: string }
interface AttemptRow { id: string; studentId: string; title: string; score: number; total: number; missedWords: string[]; createdAt: string }
interface SessionRow { id: string; mentorId: string; date: string; minutes: number; topic: string; studentId: string | null; source: 'manual' | 'live'; attendees: string[]; roomId: string | null; createdAt: string }

interface State {
  v: 1
  people: PersonRow[]
  tokens: { h: string; p: string }[]
  classes: ClassRow[]
  members: MemberRow[]
  requests: RequestRow[]
  attempts: AttemptRow[]
  sessions: SessionRow[]
  /** Live class ids and when they started, so old ones can be deleted. */
  rooms: Record<string, string>
  /** Rate-limit hits: bucket name to times (ms). */
  rate: Record<string, number[]>
}

interface RoomDoc {
  id: string
  classId: string
  mentorId: string
  mentorName: string
  subject: string
  classLevel: number
  startedAt: string
  endedAt: string | null
  /** The mentor and the approved students of the class, as of the last time someone opened the room. */
  names: [string, string][]
  presence: Record<string, [string, string]>
  seq: number
  signals: { id: number; from: string; body: unknown; at: number }[]
}

export interface Deps {
  store: BlobStore
  /** The caller's IP address, only used (hashed) for rate limits. */
  ip: string
  /** Secret mixed into IP hashes. */
  salt: string
  now?: () => Date
  /** Local test servers raise the limits; Netlify uses the defaults. */
  limits?: Partial<typeof LIMITS>
  /**
   * Optional memory shared between requests handled by the same running function. Remembers who a
   * login token belongs to for 30 seconds, so a live class's polling reads one small value, not two.
   */
  tokenCache?: Map<string, { person: PersonRow; until: number }>
}

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } })
const newId = (prefix: string) => `${prefix}_${randomBytes(9).toString('base64url')}`
const sha = (value: string) => createHash('sha256').update(value).digest('hex')
const emptyState = (): State => ({ v: 1, people: [], tokens: [], classes: [], members: [], requests: [], attempts: [], sessions: [], rooms: {}, rate: {} })
const STATE_KEY = 'state'
const roomKey = (id: string) => `room/${id}`
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

function hashPin(pin: string): string {
  const salt = randomBytes(12).toString('hex')
  return `${salt}:${scryptSync(pin, salt, 32).toString('hex')}`
}

function pinMatches(pin: string, stored: string): boolean {
  const [salt, hash] = stored.split(':')
  if (!salt || !hash) return false
  const given = scryptSync(pin, salt, 32)
  return timingSafeEqual(given, Buffer.from(hash, 'hex'))
}

function firstName(value: unknown): string {
  const name = String(value ?? '').trim().replace(/\s+/g, ' ')
  // Letters only (any language), with an optional space, dot, apostrophe or hyphen: a first name or nickname.
  if (!/^[\p{L}][\p{L} .'-]{0,18}[\p{L}.]$/u.test(name)) throw new Problem(400, 'Type a first name or nickname, 2 to 20 letters.')
  return name
}

function classLevel(value: unknown): number {
  const level = Number(value)
  if (!Number.isInteger(level) || level < 6 || level > 10) throw new Problem(400, 'Pick a class from 6 to 10.')
  return level
}

function subject(value: unknown): string {
  if (!SUBJECTS.includes(String(value))) throw new Problem(400, 'Pick a subject.')
  return String(value)
}

function text(value: unknown, max: number, message: string): string {
  const result = String(value ?? '').trim().replace(/\s+/g, ' ')
  if (!result || result.length > max) throw new Problem(400, message)
  return result
}

/** Newest first, keeping the original order for items made at the same moment. */
const newestFirst = <T extends { createdAt: string }>(items: T[]): T[] => [...items].reverse().sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0))

interface Run {
  state: State
  dirty: boolean
  /** Unique to this request and kept across retries, so a retry can tell its own earlier work from someone else's. */
  reqId: string
  /** Things to do after the state is saved, such as deleting old live-class values. */
  after: (() => Promise<void>)[]
}

export function createApi(deps: Deps) {
  const { store } = deps
  const LIM = { ...LIMITS, ...deps.limits }
  const now = () => deps.now?.() ?? new Date()
  const ipHash = sha(`${deps.salt}|${deps.ip}`).slice(0, 32)

  /* ---------- Storage ---------- */

  async function loadState(): Promise<{ state: State; etag: string | null }> {
    const found = await store.get(STATE_KEY)
    if (!found) return { state: emptyState(), etag: null }
    return { state: JSON.parse(found.data) as State, etag: found.etag }
  }

  async function saveState(state: State, etag: string | null): Promise<boolean> {
    const result = await store.set(STATE_KEY, JSON.stringify(state), etag ? { onlyIfMatch: etag } : { onlyIfNew: true })
    return result.modified
  }

  /** Reads a live class's value, changes it, and saves it only if nobody else changed it meanwhile. */
  async function updateRoom<T>(roomId: string, change: (room: RoomDoc) => T): Promise<T> {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const found = await store.get(roomKey(roomId))
      if (!found) throw new Problem(404, 'This live class is not running.')
      const room = JSON.parse(found.data) as RoomDoc
      const result = change(room)
      if ((await store.set(roomKey(roomId), JSON.stringify(room), { onlyIfMatch: found.etag })).modified) return result
      await sleep(15 + Math.random() * 40 * (attempt + 1))
    }
    throw new Problem(503, BUSY)
  }

  async function readRoom(roomId: string): Promise<RoomDoc> {
    const found = await store.get(roomKey(roomId))
    if (!found) throw new Problem(404, 'This live class is not running.')
    return JSON.parse(found.data) as RoomDoc
  }

  /* ---------- Rate limits ---------- */

  const rateCount = (run: Run, bucket: string, windowMs: number) => (run.state.rate[bucket] ?? []).filter((at) => at > now().getTime() - windowMs).length
  function rateHit(run: Run, bucket: string) {
    ;(run.state.rate[bucket] ??= []).push(now().getTime())
    run.dirty = true
  }

  /** Drops expired accounts (with everything they made) and old bookkeeping. Runs on every save, so no timer is needed. */
  function prune(run: Run) {
    const { state } = run
    const t = now().getTime()
    const gone = new Set(state.people.filter((p) => new Date(p.expiresAt).getTime() < t).map((p) => p.id))
    if (gone.size) run.dirty = true
    removePeople(run, gone)
    for (const [bucket, times] of Object.entries(state.rate)) {
      const kept = times.filter((at) => at > t - DAY)
      if (kept.length) state.rate[bucket] = kept
      else delete state.rate[bucket]
    }
    // A spammer cannot make this grow forever: keep the 1,500 busiest recent buckets.
    const buckets = Object.keys(state.rate)
    if (buckets.length > 1500) {
      buckets.sort((a, b) => Math.max(...state.rate[a]) - Math.max(...state.rate[b]))
      for (const bucket of buckets.slice(0, buckets.length - 1500)) delete state.rate[bucket]
    }
    for (const [roomId, startedAt] of Object.entries(state.rooms)) {
      if (new Date(startedAt).getTime() < t - DAY) {
        delete state.rooms[roomId]
        for (const c of state.classes) if (c.liveRoomId === roomId) c.liveRoomId = null
        run.dirty = true
        run.after.push(() => store.delete(roomKey(roomId)))
      }
    }
  }

  function removePeople(run: Run, ids: Set<string>) {
    if (!ids.size) return
    const s = run.state
    s.people = s.people.filter((p) => !ids.has(p.id))
    for (const p of s.people) if (p.createdBy && ids.has(p.createdBy)) p.createdBy = null
    s.tokens = s.tokens.filter((t) => !ids.has(t.p))
    const goneClasses = new Set(s.classes.filter((c) => ids.has(c.mentorId)).map((c) => c.id))
    s.classes = s.classes.filter((c) => !goneClasses.has(c.id))
    s.members = s.members.filter((m) => !ids.has(m.studentId) && !goneClasses.has(m.classId))
    s.requests = s.requests.filter((r) => !ids.has(r.studentId))
    // A request that an invite pointed to is gone: the invite stays, without its link.
    const requestIds = new Set(s.requests.map((r) => r.id))
    for (const m of s.members) if (m.requestId && !requestIds.has(m.requestId)) m.requestId = null
    s.attempts = s.attempts.filter((a) => !ids.has(a.studentId))
    s.sessions = s.sessions.filter((x) => !ids.has(x.mentorId))
    for (const x of s.sessions) if (x.studentId && ids.has(x.studentId)) x.studentId = null
  }

  /* ---------- Who is asking ---------- */

  const tokenOf = (request: Request) => (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')

  function personFromState(state: State, token: string): PersonRow {
    if (!token || token.length > 100) throw new Problem(401, 'Please log in to your demo account.')
    const h = sha(token)
    const link = state.tokens.find((t) => t.h === h)
    const person = link && state.people.find((p) => p.id === link.p)
    if (!person || new Date(person.expiresAt).getTime() <= now().getTime()) throw new Problem(401, 'This demo account has ended or you were logged out. Make a new one.')
    return person
  }

  function issueToken(run: Run, personId: string): string {
    const token = randomBytes(24).toString('base64url')
    run.state.tokens.push({ h: sha(token), p: personId })
    // Keep the newest few device tokens per person.
    const mine = run.state.tokens.filter((t) => t.p === personId)
    if (mine.length > LIM.tokensPerPerson) {
      const drop = new Set(mine.slice(0, mine.length - LIM.tokensPerPerson).map((t) => t.h))
      run.state.tokens = run.state.tokens.filter((t) => !drop.has(t.h))
    }
    run.dirty = true
    return token
  }

  const publicPerson = (p: PersonRow) => ({ id: p.id, role: p.role, firstName: p.firstName, classLevel: p.classLevel, username: p.username, expiresAt: new Date(p.expiresAt).toISOString() })

  function uniqueUsername(state: State, name: string): string {
    const base = name.toLowerCase().normalize('NFKD').replace(/[^a-z]/g, '').slice(0, 10) || 'student'
    for (let i = 0; i < 20; i += 1) {
      const candidate = `${base.length < 3 ? base.padEnd(3, 'x') : base}${randomInt(100, 1000)}`
      if (!state.people.some((p) => p.username === candidate)) return candidate
    }
    throw new Problem(500, 'Could not make a username. Try again.')
  }

  function createPerson(run: Run, input: { role: 'student' | 'mentor'; name: string; level: number | null; username?: string; pin?: string; createdBy?: string }) {
    if (run.state.people.length >= LIM.maxPeople) throw new Problem(503, 'The demo is full right now. Please use the quick look instead, or try again tomorrow.')
    const username = input.username ?? uniqueUsername(run.state, input.name)
    const pin = input.pin ?? String(randomInt(100000, 1000000))
    const id = newId(input.role === 'student' ? 'stu' : 'men')
    const row: PersonRow = {
      id, role: input.role, firstName: input.name, classLevel: input.level, username, pinHash: hashPin(pin),
      createdBy: input.createdBy ?? null, createdAt: now().toISOString(), expiresAt: new Date(now().getTime() + DEMO_DAYS * DAY).toISOString(),
    }
    run.state.people.push(row)
    run.dirty = true
    return { row, pin }
  }

  /* ---------- Classes ---------- */

  const approvedCount = (state: State, classId: string) => state.members.filter((m) => m.classId === classId && m.status === 'approved').length

  function classByCode(state: State, code: string) {
    const clean = code.trim().toUpperCase()
    if (!/^[A-Z2-9]{6}$/.test(clean)) throw new Problem(400, 'A class code has 6 letters and numbers.')
    const found = state.classes.find((c) => c.code === clean)
    if (!found) throw new Problem(404, 'That code did not work. Check it with your mentor.')
    return found
  }

  /** Checks a code and the seat, without changing anything. */
  function checkCode(state: State, studentId: string | null, code: string) {
    const found = classByCode(state, code)
    const already = studentId ? state.members.find((m) => m.classId === found.id && m.studentId === studentId) : undefined
    if (already?.status !== 'approved' && approvedCount(state, found.id) >= found.maxStudents) throw new Problem(409, 'This class is full.')
    return found
  }

  function joinByCode(run: Run, studentId: string, code: string) {
    const found = checkCode(run.state, studentId, code)
    const already = run.state.members.find((m) => m.classId === found.id && m.studentId === studentId)
    if (already?.status === 'approved') return
    if (already) already.status = 'approved'
    else run.state.members.push({ classId: found.id, studentId, status: 'approved', requestId: null, createdAt: now().toISOString() })
    run.dirty = true
  }

  /* ---------- Running one request ---------- */

  async function handle(request: Request): Promise<Response> {
    const url = new URL(request.url)
    const path = url.pathname.replace(/^\/api\/demo/, '') || '/'
    const method = request.method
    const isSignalPost = method === 'POST' && /^\/live\/[^/]+\/signals$/.test(path)
    let raw = ''
    try {
      if (method !== 'GET' && method !== 'HEAD') {
        raw = await request.text()
        if (raw.length > (isSignalPost ? LIM.signalBodyBytes : LIM.bodyBytes)) throw new Problem(413, 'That is too much data.')
      }
      const token = tokenOf(request)

      // Live-class messages and heartbeats only touch that class's own small value.
      const live = path.match(/^\/live\/([A-Za-z0-9_-]{4,40})(\/[a-z]+)?$/)
      if (live && live[2] && live[2] !== '/end') return await liveFast(live[1], live[2], method, token, raw, url)

      const reqId = newId('room')
      let rechecks = 0
      for (let attempt = 0; attempt < 10; attempt += 1) {
        const { state, etag } = await loadState()
        const run: Run = { state, dirty: false, reqId, after: [] }
        let response: Response
        let refused = false
        try {
          prune(run)
          response = await route(run, method, path, raw, token, live)
        } catch (problem) {
          if (!(problem instanceof Problem)) throw problem
          refused = problem.status === 401 || problem.status === 403 || problem.status === 404
          response = json({ error: problem.message }, problem.status)
        }
        // "Not found" or "not allowed" can come from a read that is a moment behind a write that just
        // happened (a new account, a new class). Netlify Blobs reads are strong here, but if the value
        // has changed since, answer again from the newer one instead of turning a person away.
        if (refused && !run.dirty && rechecks < 2) {
          rechecks += 1
          await sleep(25 + Math.random() * 25)
          if ((await loadState()).etag !== etag) continue
        }
        if (!run.dirty) return response
        if (await saveState(state, etag)) {
          for (const task of run.after) await task().catch(() => undefined)
          return response
        }
        await sleep(15 + Math.random() * 40 * (attempt + 1))
      }
      throw new Problem(503, BUSY)
    } catch (problem) {
      if (problem instanceof Problem) return json({ error: problem.message, ...(problem.status === 503 ? { retryable: true } : {}) }, problem.status)
      // Storage hiccups and anything unexpected: tell the client to try again (it does, briefly, by itself).
      console.error('demo api error', problem)
      return Response.json({ error: BUSY, retryable: true }, { status: 503, headers: { 'cache-control': 'no-store', 'retry-after': '2' } })
    }
  }

  function parseBody(raw: string): Record<string, unknown> {
    if (!raw) return {}
    try {
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, unknown>
    } catch {
      // Fall through.
    }
    throw new Problem(400, 'That request did not make sense.')
  }

  async function route(run: Run, method: string, path: string, raw: string, token: string, live: RegExpMatchArray | null): Promise<Response> {
    const input = () => parseBody(raw)
    if (method === 'POST' && path === '/accounts') return createAccount(run, input())
    if (method === 'POST' && path === '/login') return login(run, input())
    if (method === 'POST' && path === '/logout') return logout(run, token)
    const person = personFromState(run.state, token)
    deps.tokenCache?.set(sha(token), { person, until: Math.min(now().getTime() + 30000, new Date(person.expiresAt).getTime()) })
    const s = run.state
    if (method === 'GET' && path === '/me') return json({ person: publicPerson(person) })
    if (method === 'POST' && path === '/me/delete') return deleteAccount(run, person)
    if (method === 'GET' && path === '/student/attempts') { requireRole(person, 'student'); return json({ attempts: attemptsFor(s, person.id) }) }
    if (method === 'POST' && path === '/student/attempts') return saveAttempt(run, person, input())
    if (method === 'GET' && path === '/student/classes') return studentClasses(s, person)
    if (method === 'POST' && path === '/student/ask') return askToJoin(run, person, input())
    if (method === 'POST' && path === '/student/join-code') { requireRole(person, 'student'); joinByCode(run, person.id, String(input().code ?? '')); return json({ ok: true }) }
    if (method === 'POST' && path === '/student/answer-invite') return answerInvite(run, person, input())
    if (method === 'POST' && path === '/student/requests') return postRequest(run, person, input())
    if (method === 'POST' && path === '/student/requests/close') return closeRequest(run, person, input())
    if (method === 'GET' && path === '/mentor/overview') return mentorOverview(s, person)
    if (method === 'POST' && path === '/mentor/students') return addStudent(run, person, input())
    if (method === 'POST' && path === '/mentor/sessions') return addSession(run, person, input())
    if (method === 'POST' && path === '/mentor/sessions/delete') return removeSession(run, person, input())
    if (method === 'GET' && path === '/mentor/classes') return mentorClasses(s, person)
    if (method === 'POST' && path === '/mentor/classes') return createClass(run, person, input())
    if (method === 'POST' && path === '/mentor/answer-join') return answerJoin(run, person, input())
    if (method === 'POST' && path === '/mentor/invite') return invite(run, person, input())
    if (method === 'POST' && path === '/mentor/live/start') return startLive(run, person, input())
    if (live) {
      const [, roomId, action = ''] = live
      if (method === 'GET' && action === '') return getRoom(run, person, roomId)
      if (method === 'POST' && action === '/end') return endRoom(run, person, roomId)
    }
    return json({ error: 'Not found.' }, 404)
  }

  /* ---------- Accounts ---------- */

  function createAccount(run: Run, input: Record<string, unknown>) {
    const role = input.role === 'mentor' ? 'mentor' : input.role === 'student' ? 'student' : null
    if (!role) throw new Problem(400, 'Choose student or mentor.')
    const name = firstName(input.firstName)
    const level = role === 'student' ? classLevel(input.classLevel) : null
    if (role === 'student' && input.classCode) checkCode(run.state, null, String(input.classCode))
    if (rateCount(run, `create:${ipHash}`, 3600000) >= LIM.accountsPerIpPerHour) throw new Problem(429, 'Too many demo accounts from here. Please wait an hour.')
    if (rateCount(run, 'create:all', DAY) >= LIM.accountsPerDay) throw new Problem(429, 'The demo is very busy today. Please use the quick look instead.')
    const made = createPerson(run, { role, name, level })
    rateHit(run, `create:${ipHash}`)
    rateHit(run, 'create:all')
    if (role === 'student' && input.classCode) joinByCode(run, made.row.id, String(input.classCode))
    const token = issueToken(run, made.row.id)
    return json({ token, pin: made.pin, person: publicPerson(made.row) }, 201)
  }

  function login(run: Run, input: Record<string, unknown>) {
    const username = String(input.username ?? '').trim().toLowerCase().replace(/^@/, '')
    const pin = String(input.pin ?? '').trim()
    if (!/^[a-z][a-z0-9]{2,15}$/.test(username) || !/^\d{6}$/.test(pin)) throw new Problem(400, 'Type your username and your 6-number PIN.')
    // Limits by this device's network, and per username, so nobody can guess PINs quickly.
    if (rateCount(run, `pin:${ipHash}`, 15 * 60000) >= LIM.pinTriesPerIpPerQuarter || rateCount(run, `pin-user:${username}`, 3600000) >= LIM.pinTriesPerUserPerHour) {
      throw new Problem(429, 'Too many tries. Please wait 15 minutes, or ask your mentor.')
    }
    const person = run.state.people.find((p) => p.username === username)
    if (!person || !pinMatches(pin, person.pinHash)) {
      rateHit(run, `pin:${ipHash}`)
      // Only real usernames get their own counter, so made-up names cannot fill the store.
      if (person) rateHit(run, `pin-user:${username}`)
      // handle() saves the failed-try count even though this request answers with an error.
      throw new Problem(401, 'That username and PIN did not match.')
    }
    return json({ token: issueToken(run, person.id), person: publicPerson(person) })
  }

  function logout(run: Run, token: string) {
    if (token) {
      const h = sha(token)
      if (run.state.tokens.some((t) => t.h === h)) {
        run.state.tokens = run.state.tokens.filter((t) => t.h !== h)
        run.dirty = true
      }
      deps.tokenCache?.delete(h)
    }
    return json({ ok: true })
  }

  function deleteAccount(run: Run, person: PersonRow) {
    for (const t of run.state.tokens.filter((x) => x.p === person.id)) deps.tokenCache?.delete(t.h)
    removePeople(run, new Set([person.id]))
    run.dirty = true
    return json({ ok: true })
  }

  /* ---------- Students ---------- */

  function requireRole(person: PersonRow, role: 'student' | 'mentor') {
    if (person.role !== role) throw new Problem(403, role === 'student' ? 'Only students can do this.' : 'Only mentors can do this.')
  }

  const attemptsFor = (state: State, studentId: string) =>
    newestFirst(state.attempts.filter((a) => a.studentId === studentId)).map((a) => ({ id: a.id, title: a.title, score: a.score, total: a.total, missedWords: a.missedWords, createdAt: a.createdAt }))

  function saveAttempt(run: Run, person: PersonRow, input: Record<string, unknown>) {
    requireRole(person, 'student')
    const title = text(input.title, 80, 'The quiz needs a title.')
    const total = Number(input.total)
    const score = Number(input.score)
    if (!Number.isInteger(total) || total < 1 || total > 20 || !Number.isInteger(score) || score < 0 || score > total) throw new Problem(400, 'That score does not look right.')
    const missed = Array.isArray(input.missedWords) ? input.missedWords : []
    if (missed.length > 20) throw new Problem(400, 'Too many missed words.')
    const words = missed.map((word) => String(word).trim().slice(0, 30)).filter((word) => /^[\p{L}\d' .,-]+$/u.test(word))
    const mine = run.state.attempts.filter((a) => a.studentId === person.id)
    if (mine.length >= LIM.attemptsPerStudent) throw new Problem(429, 'This demo account has saved a lot of quizzes already.')
    if (run.state.attempts.length >= LIM.attemptsTotal) throw new Problem(429, 'The demo is full of quiz results right now. Please try again tomorrow.')
    run.state.attempts.push({ id: newId('att'), studentId: person.id, title, score, total, missedWords: words, createdAt: now().toISOString() })
    run.dirty = true
    return json({ ok: true }, 201)
  }

  function studentClasses(state: State, person: PersonRow) {
    requireRole(person, 'student')
    const rows = newestFirst(state.classes).slice(0, 60).map((c) => {
      const mentor = state.people.find((p) => p.id === c.mentorId)
      const mine = state.members.find((m) => m.classId === c.id && m.studentId === person.id)
      return {
        id: c.id, subject: c.subject, classLevel: c.classLevel, weeklySlot: c.weeklySlot,
        mentorFirstName: mentor?.firstName ?? 'Mentor', college: '', verified: true, badge: 'Demo mentor',
        seatsLeft: c.maxStudents - approvedCount(state, c.id), myStatus: mine?.status ?? null,
        liveRoomId: mine?.status === 'approved' ? c.liveRoomId : null,
      }
    })
    const requests = state.requests.filter((r) => r.studentId === person.id && r.status === 'open').map((r) => ({ id: r.id, subject: r.subject, status: r.status }))
    return json({
      studentName: person.firstName,
      classLevel: person.classLevel,
      myClasses: rows.filter((item) => item.myStatus),
      // Open classes for the student's own class level first.
      openClasses: rows.filter((item) => !item.myStatus).sort((a, b) => Number(b.classLevel === person.classLevel) - Number(a.classLevel === person.classLevel)),
      myRequests: requests,
    })
  }

  function askToJoin(run: Run, person: PersonRow, input: Record<string, unknown>) {
    requireRole(person, 'student')
    const classId = String(input.classId)
    if (!run.state.classes.some((c) => c.id === classId)) throw new Problem(404, 'That class is gone.')
    if (!run.state.members.some((m) => m.classId === classId && m.studentId === person.id)) {
      run.state.members.push({ classId, studentId: person.id, status: 'pending', requestId: null, createdAt: now().toISOString() })
      run.dirty = true
    }
    return json({ ok: true })
  }

  function answerInvite(run: Run, person: PersonRow, input: Record<string, unknown>) {
    requireRole(person, 'student')
    const classId = String(input.classId)
    const found = run.state.members.find((m) => m.classId === classId && m.studentId === person.id && m.status === 'invited')
    if (!found) return json({ ok: true })
    if (input.accept) {
      found.status = 'approved'
      const req = found.requestId ? run.state.requests.find((r) => r.id === found.requestId) : undefined
      if (req) req.status = 'matched'
    } else {
      run.state.members = run.state.members.filter((m) => m !== found)
    }
    run.dirty = true
    return json({ ok: true })
  }

  function postRequest(run: Run, person: PersonRow, input: Record<string, unknown>) {
    requireRole(person, 'student')
    const chosen = subject(input.subject)
    const open = run.state.requests.some((r) => r.studentId === person.id && r.subject === chosen && r.status === 'open')
    if (!open) {
      if (run.state.requests.filter((r) => r.studentId === person.id).length >= 10) throw new Problem(429, 'You have asked for help many times already. Close an old request first.')
      run.state.requests.push({ id: newId('req'), studentId: person.id, subject: chosen, classLevel: person.classLevel, status: 'open', createdAt: now().toISOString() })
      run.dirty = true
    }
    return json({ ok: true })
  }

  function closeRequest(run: Run, person: PersonRow, input: Record<string, unknown>) {
    requireRole(person, 'student')
    const found = run.state.requests.find((r) => r.id === String(input.id) && r.studentId === person.id)
    if (found) {
      found.status = 'closed'
      run.dirty = true
    }
    return json({ ok: true })
  }

  /* ---------- Mentors ---------- */

  function ownClass(state: State, person: PersonRow, classId: unknown) {
    const found = state.classes.find((c) => c.id === String(classId) && c.mentorId === person.id)
    if (!found) throw new Problem(404, 'That is not one of your classes.')
    return found
  }

  /** Only students in this mentor's classes (approved), or students this mentor added. */
  function mentorStudents(state: State, mentorId: string) {
    const myClasses = new Set(state.classes.filter((c) => c.mentorId === mentorId).map((c) => c.id))
    const inMyClass = new Set(state.members.filter((m) => m.status === 'approved' && myClasses.has(m.classId)).map((m) => m.studentId))
    return state.people.filter((p) => p.role === 'student' && (p.createdBy === mentorId || inMyClass.has(p.id))).sort((a, b) => a.firstName.localeCompare(b.firstName))
  }

  function mentorOverview(state: State, person: PersonRow) {
    requireRole(person, 'mentor')
    const sessions = [...state.sessions].filter((x) => x.mentorId === person.id).reverse().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    return json({
      mentorName: person.firstName,
      students: mentorStudents(state, person.id).map((s) => ({ id: s.id, username: s.username, displayName: s.firstName, classLevel: s.classLevel, attempts: attemptsFor(state, s.id) })),
      sessions: sessions.map((x) => ({ id: x.id, date: x.date.slice(0, 10), minutes: x.minutes, topic: x.topic, studentId: x.studentId, source: x.source, attendees: x.attendees })),
    })
  }

  function addStudent(run: Run, person: PersonRow, input: Record<string, unknown>) {
    requireRole(person, 'mentor')
    const name = firstName(input.displayName)
    const level = classLevel(input.classLevel)
    const username = String(input.username ?? '').trim().toLowerCase()
    const pin = String(input.pin ?? '')
    if (!/^[a-z][a-z0-9]{2,15}$/.test(username)) throw new Problem(400, 'Usernames are 3 to 16 small letters or numbers, starting with a letter.')
    if (!/^\d{6}$/.test(pin)) throw new Problem(400, 'The PIN must be 6 numbers.')
    if (run.state.people.some((p) => p.username === username)) throw new Problem(409, 'That username is taken. Try another.')
    if (run.state.people.filter((p) => p.createdBy === person.id).length >= LIM.studentsPerMentor) throw new Problem(429, `A demo mentor can add up to ${LIM.studentsPerMentor} students.`)
    createPerson(run, { role: 'student', name, level, username, pin, createdBy: person.id })
    return json({ ok: true }, 201)
  }

  function addSession(run: Run, person: PersonRow, input: Record<string, unknown>) {
    requireRole(person, 'mentor')
    const date = String(input.date ?? '')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) throw new Problem(400, 'Pick a date.')
    const minutes = Number(input.minutes)
    if (!Number.isInteger(minutes) || minutes < 5 || minutes > 600) throw new Problem(400, 'Minutes must be between 5 and 600.')
    const topic = text(input.topic, 80, 'Add a short topic.')
    let studentId: string | null = null
    if (input.studentId) {
      if (!mentorStudents(run.state, person.id).some((s) => s.id === input.studentId)) throw new Problem(400, 'Pick one of your students.')
      studentId = String(input.studentId)
    }
    if (run.state.sessions.filter((x) => x.mentorId === person.id).length >= LIM.sessionsPerMentor) throw new Problem(429, 'This demo mentor has logged a lot of sessions already.')
    run.state.sessions.push({ id: newId('ses'), mentorId: person.id, date, minutes, topic, studentId, source: 'manual', attendees: [], roomId: null, createdAt: now().toISOString() })
    run.dirty = true
    return json({ ok: true }, 201)
  }

  function removeSession(run: Run, person: PersonRow, input: Record<string, unknown>) {
    requireRole(person, 'mentor')
    const before = run.state.sessions.length
    run.state.sessions = run.state.sessions.filter((x) => !(x.id === String(input.id) && x.mentorId === person.id))
    if (run.state.sessions.length !== before) run.dirty = true
    return json({ ok: true })
  }

  function mentorClasses(state: State, person: PersonRow) {
    requireRole(person, 'mentor')
    const classes = state.classes.filter((c) => c.mentorId === person.id)
    const ids = new Set(classes.map((c) => c.id))
    const members = state.members.filter((m) => ids.has(m.classId)).map((m) => {
      const p = state.people.find((x) => x.id === m.studentId)
      return { ...m, id: m.studentId, firstName: p?.firstName ?? 'Student', classLevel: p?.classLevel ?? null }
    })
    const invitedRequests = new Set(members.filter((m) => m.status === 'invited' && m.requestId).map((m) => m.requestId))
    // Help requests show only the subject and class. Never a name.
    const requests = newestFirst(state.requests.filter((r) => r.status === 'open')).slice(0, 40)
    return json({
      mentorName: person.firstName,
      college: '',
      verified: true,
      badge: 'Demo mentor',
      classes: classes.map((c) => {
        const mine = members.filter((m) => m.classId === c.id)
        const who = (m: (typeof mine)[number]) => ({ id: m.id, name: m.firstName, classLevel: m.classLevel })
        return {
          id: c.id, subject: c.subject, classLevel: c.classLevel, weeklySlot: c.weeklySlot, maxStudents: c.maxStudents, code: c.code,
          members: mine.filter((m) => m.status === 'approved').map(who),
          pending: mine.filter((m) => m.status === 'pending').map(who),
          invitedCount: mine.filter((m) => m.status === 'invited').length,
          liveRoomId: c.liveRoomId,
        }
      }),
      requests: requests.map((r) => ({ id: r.id, subject: r.subject, classLevel: r.classLevel, createdAt: r.createdAt, invited: invitedRequests.has(r.id) })),
    })
  }

  function createClass(run: Run, person: PersonRow, input: Record<string, unknown>) {
    requireRole(person, 'mentor')
    const chosen = subject(input.subject)
    const level = classLevel(input.classLevel)
    const slot = text(input.weeklySlot, 40, 'Say when the class meets, like "Saturdays, 10 AM".')
    const max = Number(input.maxStudents)
    if (!Number.isInteger(max) || max < 1 || max > 12) throw new Problem(400, 'A class can have 1 to 12 students.')
    if (run.state.classes.filter((c) => c.mentorId === person.id).length >= LIM.classesPerMentor) throw new Problem(429, `A demo mentor can make up to ${LIM.classesPerMentor} classes.`)
    for (let i = 0; i < 10; i += 1) {
      const code = Array.from({ length: 6 }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join('')
      if (run.state.classes.some((c) => c.code === code)) continue
      run.state.classes.push({ id: newId('cls'), mentorId: person.id, subject: chosen, classLevel: level, weeklySlot: slot, maxStudents: max, code, createdAt: now().toISOString(), liveRoomId: null })
      run.dirty = true
      return json({ ok: true }, 201)
    }
    throw new Problem(500, 'Could not make a class code. Try again.')
  }

  function answerJoin(run: Run, person: PersonRow, input: Record<string, unknown>) {
    requireRole(person, 'mentor')
    const cls = ownClass(run.state, person, input.classId)
    const pending = run.state.members.find((m) => m.classId === cls.id && m.studentId === String(input.studentId) && m.status === 'pending')
    if (input.approve) {
      if (approvedCount(run.state, cls.id) >= cls.maxStudents) throw new Problem(409, 'This class is full.')
      if (pending) pending.status = 'approved'
    } else if (pending) {
      run.state.members = run.state.members.filter((m) => m !== pending)
    }
    run.dirty = true
    return json({ ok: true })
  }

  function invite(run: Run, person: PersonRow, input: Record<string, unknown>) {
    requireRole(person, 'mentor')
    const cls = ownClass(run.state, person, input.classId)
    const req = run.state.requests.find((r) => r.id === String(input.requestId) && r.status === 'open')
    if (!req) throw new Problem(404, 'This request is closed.')
    if (req.subject !== cls.subject || req.classLevel !== cls.classLevel) throw new Problem(400, 'Invite students to a class with the same subject and class.')
    if (!run.state.members.some((m) => m.classId === cls.id && m.studentId === req.studentId)) {
      run.state.members.push({ classId: cls.id, studentId: req.studentId, status: 'invited', requestId: req.id, createdAt: now().toISOString() })
      run.dirty = true
    }
    return json({ ok: true })
  }

  /* ---------- Live classes ---------- */

  const membersOf = (state: State, classId: string) => state.members.filter((m) => m.classId === classId && m.status === 'approved').map((m) => state.people.find((p) => p.id === m.studentId)).filter((p): p is PersonRow => Boolean(p))

  async function startLive(run: Run, person: PersonRow, input: Record<string, unknown>) {
    requireRole(person, 'mentor')
    const cls = ownClass(run.state, person, input.classId)
    if (cls.liveRoomId) {
      // Make sure the room really is still open (an old one may have been cleaned up).
      const open = await store.get(roomKey(cls.liveRoomId)).then((found) => (found ? !(JSON.parse(found.data) as RoomDoc).endedAt : false))
      if (open) return json({ roomId: cls.liveRoomId })
    }
    const id = run.reqId
    const room: RoomDoc = {
      id, classId: cls.id, mentorId: person.id, mentorName: person.firstName, subject: cls.subject, classLevel: cls.classLevel,
      startedAt: now().toISOString(), endedAt: null,
      names: [[person.id, person.firstName], ...membersOf(run.state, cls.id).map((m): [string, string] => [m.id, m.firstName])],
      presence: {}, seq: 0, signals: [],
    }
    // On a retry after a busy moment the room already exists: that is fine, it is this request's own.
    await store.set(roomKey(id), JSON.stringify(room), { onlyIfNew: true })
    cls.liveRoomId = id
    run.state.rooms[id] = room.startedAt
    run.dirty = true
    return json({ roomId: id }, 201)
  }

  const allowedIn = (room: RoomDoc, personId: string) => room.names.some(([id]) => id === personId)

  /** Opening the room is the one step that checks the class's current members and refreshes who may come in. */
  async function getRoom(run: Run, person: PersonRow, roomId: string) {
    const room = await readRoom(roomId)
    const cls = run.state.classes.find((c) => c.id === room.classId)
    const members = cls ? membersOf(run.state, cls.id) : []
    // Only the mentor and the approved students of this class can get in.
    if (room.mentorId !== person.id && !members.some((m) => m.id === person.id)) throw new Problem(403, 'Only the mentor and students of this class can join.')
    const names: [string, string][] = [[room.mentorId, room.mentorName], ...members.map((m): [string, string] => [m.id, m.firstName])]
    if (!room.endedAt && JSON.stringify(names) !== JSON.stringify(room.names)) await updateRoom(roomId, (doc) => { doc.names = names })
    return json({
      id: room.id, title: `${room.subject} · Class ${room.classLevel}`, mentorId: room.mentorId,
      names, ended: Boolean(room.endedAt),
    })
  }

  /**
   * Ending is safe to repeat: the first call ends the class, and every call (a retry, a second tap,
   * two at once) returns the same summary and makes sure the verified session exists exactly once.
   */
  async function endRoom(run: Run, person: PersonRow, roomId: string) {
    const room = await readRoom(roomId)
    if (room.mentorId !== person.id) throw new Problem(403, allowedIn(room, person.id) ? 'Only the mentor can end the class.' : 'Only the mentor and students of this class can join.')
    const closed = room.endedAt
      ? room
      : await updateRoom(roomId, (doc) => {
        // Whoever gets here first ends the class; a second "end" at the same moment changes nothing.
        doc.endedAt ??= now().toISOString()
        doc.signals = []
        return doc
      })
    const ended = new Date(closed.endedAt ?? now().toISOString())
    const cls = run.state.classes.find((c) => c.id === closed.classId)
    if (cls?.liveRoomId === roomId) {
      cls.liveRoomId = null
      run.dirty = true
    }
    // The server's own record of who was here, from the heartbeats every minute.
    const students = Object.entries(closed.presence).filter(([id]) => id !== person.id && allowedIn(closed, id))
    if (!students.length) return json({ saved: false, minutes: 0, attendees: 0, note: 'Nobody joined, so no hours were saved. A live class only counts when students come.' })
    const start = Math.min(...students.map(([, [first]]) => new Date(first).getTime()))
    const end = Math.min(ended.getTime(), Math.max(...students.map(([, [, last]]) => new Date(last).getTime() + 15000)))
    const minutes = Math.max(1, Math.ceil((end - start) / 60000))
    const names = students.map(([id]) => closed.names.find(([nameId]) => nameId === id)?.[1] ?? 'Student')
    const localDate = new Date(ended.getTime() + 330 * 60000).toISOString().slice(0, 10)
    const saved = run.state.sessions.find((x) => x.roomId === roomId)
    if (!saved) {
      run.state.sessions.push({
        id: newId('ses'), mentorId: person.id, date: localDate, minutes, topic: `Live class: ${closed.subject} · Class ${closed.classLevel}`,
        studentId: students.length === 1 ? students[0][0] : null, source: 'live', attendees: names, roomId, createdAt: ended.toISOString(),
      })
      run.dirty = true
    }
    return json({ saved: true, minutes: saved?.minutes ?? minutes, attendees: saved?.attendees.length ?? students.length, note: 'It is in Sessions & hours and on the certificate, counted by the server from when students were in the room.' })
  }

  /**
   * Heartbeats and live-class messages. These happen every second or so, so they read only the
   * class's own small value (and the login token's owner, remembered for 30 seconds when a cache is given).
   */
  async function liveFast(roomId: string, action: string, method: string, token: string, raw: string, url: URL): Promise<Response> {
    const person = await personForRoom(token)
    const room = await readRoom(roomId)
    if (!allowedIn(room, person.id)) throw new Problem(403, 'Only the mentor and students of this class can join.')
    const isMentor = room.mentorId === person.id
    const t = now()

    if (method === 'POST' && action === '/heartbeat') {
      if (room.endedAt) return json({ ended: true })
      await updateRoom(roomId, (doc) => {
        const at = t.toISOString()
        doc.presence[person.id] = [doc.presence[person.id]?.[0] ?? at, at]
      })
      return json({ ended: false })
    }

    if (method === 'POST' && action === '/signals') {
      if (room.endedAt) return json({ ended: true })
      const input = parseBody(raw)
      const signals = Array.isArray(input.signals) ? input.signals.slice(0, 40) : []
      const clean: unknown[] = []
      for (const signal of signals) {
        if (!signal || typeof signal !== 'object') continue
        const item = signal as Record<string, unknown>
        // Nobody can speak for someone else, and only the mentor can end the class or mute people.
        if (item.from !== person.id) throw new Problem(403, 'Wrong sender.')
        if ((item.type === 'end' || item.type === 'mute' || item.type === 'board') && !isMentor) throw new Problem(403, 'Only the mentor can do that.')
        if (JSON.stringify(item).length > 20_000) throw new Problem(413, 'That message is too big.')
        clean.push(item)
      }
      if (!clean.length) return json({ ended: false })
      await updateRoom(roomId, (doc) => {
        const cutoff = t.getTime() - SIGNAL_KEEP_MS
        doc.signals = doc.signals.filter((s) => s.at >= cutoff)
        for (const body of clean) {
          doc.seq += 1
          doc.signals.push({ id: doc.seq, from: person.id, body, at: t.getTime() })
        }
        // Keep the stored size small: drop the oldest messages first.
        let size = JSON.stringify(doc.signals).length
        while (size > LIM.roomSignalBytes && doc.signals.length > 1) {
          size -= JSON.stringify(doc.signals[0]).length + 1
          doc.signals.shift()
        }
      })
      return json({ ended: false })
    }

    if (method === 'GET' && action === '/signals') {
      const after = Number(url.searchParams.get('after') ?? '0')
      // New arrivals start from now, so they do not replay old set-up messages.
      if (url.searchParams.get('start') === '1') return json({ signals: [], last: room.seq, ended: Boolean(room.endedAt) })
      const fresh = room.signals.filter((s) => s.id > (Number.isFinite(after) ? after : 0) && s.from !== person.id).slice(0, 200)
      return json({ signals: fresh.map((s) => s.body), last: fresh.length ? fresh[fresh.length - 1].id : after, ended: Boolean(room.endedAt) })
    }
    return json({ error: 'Not found.' }, 404)
  }

  async function personForRoom(token: string): Promise<PersonRow> {
    const h = token ? sha(token) : ''
    const cached = h ? deps.tokenCache?.get(h) : undefined
    if (cached && cached.until > now().getTime() && new Date(cached.person.expiresAt).getTime() > now().getTime()) return cached.person
    const { state } = await loadState()
    const person = personFromState(state, token)
    deps.tokenCache?.set(h, { person, until: Math.min(now().getTime() + 30000, new Date(person.expiresAt).getTime()) })
    return person
  }

  return { handle }
}
