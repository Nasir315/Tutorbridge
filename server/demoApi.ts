/**
 * The demo-account API (/api/demo/...). It runs in a Netlify Function with Netlify Database (Postgres),
 * and in the tests with PGlite. Plain SQL with bound parameters only.
 *
 * Demo safety:
 *  - Students give a first name and a class. Mentors give a first name. Nothing else.
 *  - Every account and everything it made is deleted 7 days after it was made.
 *  - Log in with a device token (kept on the device) or a username and 6-digit PIN.
 *  - Light rate limits on making accounts and on PIN tries, by a hash of the IP address.
 *  - Mentors only see students who joined one of their classes, or whom they added.
 */
import { createHash, randomBytes, randomInt, scryptSync, timingSafeEqual } from 'node:crypto'

export type Query = <T = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<T[]>

export interface Deps {
  query: Query
  /** The caller's IP address, only used (hashed) for rate limits. */
  ip: string
  /** Secret mixed into IP hashes. */
  salt: string
  now?: () => Date
  /** Local test servers raise the limits; Netlify uses the defaults. */
  limits?: Partial<typeof LIMITS>
}

const DAY = 86400000
export const DEMO_DAYS = 7
const SUBJECTS = ['English', 'Maths', 'Science', 'Social Science']
const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
/** Light limits. Per-IP numbers allow a classroom sharing one Wi-Fi; the per-user PIN limit stops guessing. */
export const LIMITS = { accountsPerIpPerHour: 30, accountsPerDay: 500, pinTriesPerIpPerQuarter: 20, pinTriesPerUserPerHour: 10 }

class Problem extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

interface Person { id: string; role: 'student' | 'mentor'; first_name: string; class_level: number | null; username: string; expires_at: string }

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } })
const newId = (prefix: string) => `${prefix}_${randomBytes(9).toString('base64url')}`
const sha = (text: string) => createHash('sha256').update(text).digest('hex')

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

async function body(request: Request): Promise<Record<string, unknown>> {
  const raw = await request.text()
  if (raw.length > 64_000) throw new Problem(413, 'That is too much data.')
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, unknown>
  } catch {
    // Fall through.
  }
  throw new Problem(400, 'That request did not make sense.')
}

const BASE_LIMITS = LIMITS

export function createApi(deps: Deps) {
  const { query } = deps
  const LIMITS = { ...BASE_LIMITS, ...deps.limits }
  const now = () => deps.now?.() ?? new Date()
  const ipHash = sha(`${deps.salt}|${deps.ip}`).slice(0, 32)

  async function rate(bucket: string, limit: number, windowMs: number): Promise<boolean> {
    const since = new Date(now().getTime() - windowMs).toISOString()
    const [row] = await query<{ n: string }>('select count(*)::text as n from demo_rate where bucket = $1 and at > $2', [bucket, since])
    return Number(row?.n ?? 0) < limit
  }
  const hit = (bucket: string) => query('insert into demo_rate (bucket, at) values ($1, $2)', [bucket, now().toISOString()])

  async function cleanUp() {
    await query('delete from demo_people where expires_at < $1', [now().toISOString()])
    await query('delete from demo_rate where at < $1', [new Date(now().getTime() - DAY).toISOString()])
    await query('delete from demo_signals where created_at < $1', [new Date(now().getTime() - 10 * 60000).toISOString()])
  }

  async function issueToken(personId: string): Promise<string> {
    const token = randomBytes(24).toString('base64url')
    await query('insert into demo_tokens (token_hash, person_id) values ($1, $2)', [sha(token), personId])
    return token
  }

  async function me(request: Request): Promise<Person> {
    const token = (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
    if (!token || token.length > 100) throw new Problem(401, 'Please log in to your demo account.')
    const [person] = await query<Person>(
      `select p.id, p.role, p.first_name, p.class_level, p.username, p.expires_at from demo_tokens t join demo_people p on p.id = t.person_id
       where t.token_hash = $1 and p.expires_at > $2`,
      [sha(token), now().toISOString()],
    )
    if (!person) throw new Problem(401, 'This demo account has ended or you were logged out. Make a new one.')
    return person
  }

  const publicPerson = (p: Person) => ({ id: p.id, role: p.role, firstName: p.first_name, classLevel: p.class_level, username: p.username, expiresAt: new Date(p.expires_at).toISOString() })

  async function uniqueUsername(name: string): Promise<string> {
    const base = name.toLowerCase().normalize('NFKD').replace(/[^a-z]/g, '').slice(0, 10) || 'student'
    for (let i = 0; i < 20; i += 1) {
      const candidate = `${base.length < 3 ? base.padEnd(3, 'x') : base}${randomInt(100, 1000)}`
      const [taken] = await query('select 1 from demo_people where username = $1', [candidate])
      if (!taken) return candidate
    }
    throw new Problem(500, 'Could not make a username. Try again.')
  }

  async function createPerson(input: { role: 'student' | 'mentor'; name: string; level: number | null; username?: string; pin?: string; createdBy?: string }) {
    const username = input.username ?? (await uniqueUsername(input.name))
    const pin = input.pin ?? String(randomInt(100000, 1000000))
    const id = newId(input.role === 'student' ? 'stu' : 'men')
    const expires = new Date(now().getTime() + DEMO_DAYS * DAY).toISOString()
    await query(
      'insert into demo_people (id, role, first_name, class_level, username, pin_hash, created_by, created_at, expires_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [id, input.role, input.name, input.level, username, hashPin(pin), input.createdBy ?? null, now().toISOString(), expires],
    )
    return { id, username, pin }
  }

  async function classByCode(code: string) {
    const clean = code.trim().toUpperCase()
    if (!/^[A-Z2-9]{6}$/.test(clean)) throw new Problem(400, 'A class code has 6 letters and numbers.')
    const [found] = await query<{ id: string; max_students: number; approved: string }>(
      `select c.id, c.max_students, (select count(*) from demo_members m where m.class_id = c.id and m.status = 'approved')::text as approved
       from demo_classes c where c.code = $1`,
      [clean],
    )
    if (!found) throw new Problem(404, 'That code did not work. Check it with your mentor.')
    return found
  }

  async function joinByCode(studentId: string, code: string) {
    const found = await classByCode(code)
    const [already] = await query<{ status: string }>('select status from demo_members where class_id = $1 and student_id = $2', [found.id, studentId])
    if (already?.status === 'approved') return
    if (Number(found.approved) >= found.max_students) throw new Problem(409, 'This class is full.')
    await query(
      `insert into demo_members (class_id, student_id, status) values ($1, $2, 'approved')
       on conflict (class_id, student_id) do update set status = 'approved'`,
      [found.id, studentId],
    )
  }

  /* ---------- Accounts ---------- */

  async function createAccount(request: Request) {
    const input = await body(request)
    const role = input.role === 'mentor' ? 'mentor' : input.role === 'student' ? 'student' : null
    if (!role) throw new Problem(400, 'Choose student or mentor.')
    const name = firstName(input.firstName)
    const level = role === 'student' ? classLevel(input.classLevel) : null
    if (role === 'student' && input.classCode) await classByCode(String(input.classCode))
    await cleanUp()
    if (!(await rate(`create:${ipHash}`, LIMITS.accountsPerIpPerHour, 3600000))) throw new Problem(429, 'Too many demo accounts from here. Please wait an hour.')
    if (!(await rate('create:all', LIMITS.accountsPerDay, DAY))) throw new Problem(429, 'The demo is very busy today. Please use the quick look instead.')
    await hit(`create:${ipHash}`)
    await hit('create:all')
    const made = await createPerson({ role, name, level })
    if (role === 'student' && input.classCode) await joinByCode(made.id, String(input.classCode))
    const token = await issueToken(made.id)
    const [person] = await query<Person>('select id, role, first_name, class_level, username, expires_at from demo_people where id = $1', [made.id])
    return json({ token, pin: made.pin, person: publicPerson(person) }, 201)
  }

  async function login(request: Request) {
    const input = await body(request)
    const username = String(input.username ?? '').trim().toLowerCase().replace(/^@/, '')
    const pin = String(input.pin ?? '').trim()
    if (!/^[a-z][a-z0-9]{2,15}$/.test(username) || !/^\d{6}$/.test(pin)) throw new Problem(400, 'Type your username and your 6-number PIN.')
    // Limits by this device's network, and per username, so nobody can guess PINs quickly.
    if (!(await rate(`pin:${ipHash}`, LIMITS.pinTriesPerIpPerQuarter, 15 * 60000)) || !(await rate(`pin-user:${username}`, LIMITS.pinTriesPerUserPerHour, 3600000))) {
      throw new Problem(429, 'Too many tries. Please wait 15 minutes, or ask your mentor.')
    }
    const [person] = await query<Person & { pin_hash: string }>(
      'select id, role, first_name, class_level, username, expires_at, pin_hash from demo_people where username = $1 and expires_at > $2',
      [username, now().toISOString()],
    )
    if (!person || !pinMatches(pin, person.pin_hash)) {
      await hit(`pin:${ipHash}`)
      await hit(`pin-user:${username}`)
      throw new Problem(401, 'That username and PIN did not match.')
    }
    return json({ token: await issueToken(person.id), person: publicPerson(person) })
  }

  async function logout(request: Request) {
    const token = (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
    if (token) await query('delete from demo_tokens where token_hash = $1', [sha(token)])
    return json({ ok: true })
  }

  async function deleteAccount(person: Person) {
    await query('delete from demo_people where id = $1', [person.id])
    return json({ ok: true })
  }

  /* ---------- Students ---------- */

  function requireRole(person: Person, role: 'student' | 'mentor') {
    if (person.role !== role) throw new Problem(403, role === 'student' ? 'Only students can do this.' : 'Only mentors can do this.')
  }

  async function attempts(studentIds: string[]) {
    if (!studentIds.length) return new Map<string, unknown[]>()
    const rows = await query<{ id: string; student_id: string; title: string; score: number; total: number; missed_words: string[] | string; created_at: string }>(
      'select id, student_id, title, score, total, missed_words, created_at from demo_attempts where student_id = any($1) order by created_at desc',
      [studentIds],
    )
    const map = new Map<string, unknown[]>()
    for (const row of rows) {
      const list = map.get(row.student_id) ?? []
      list.push({ id: row.id, title: row.title, score: row.score, total: row.total, missedWords: typeof row.missed_words === 'string' ? JSON.parse(row.missed_words) : row.missed_words, createdAt: new Date(row.created_at).toISOString() })
      map.set(row.student_id, list)
    }
    return map
  }

  async function saveAttempt(person: Person, request: Request) {
    requireRole(person, 'student')
    const input = await body(request)
    const title = text(input.title, 80, 'The quiz needs a title.')
    const total = Number(input.total)
    const score = Number(input.score)
    if (!Number.isInteger(total) || total < 1 || total > 20 || !Number.isInteger(score) || score < 0 || score > total) throw new Problem(400, 'That score does not look right.')
    const missed = Array.isArray(input.missedWords) ? input.missedWords : []
    if (missed.length > 20) throw new Problem(400, 'Too many missed words.')
    const words = missed.map((word) => String(word).trim().slice(0, 30)).filter((word) => /^[\p{L}\d' .,-]+$/u.test(word))
    const [{ n }] = await query<{ n: string }>('select count(*)::text as n from demo_attempts where student_id = $1', [person.id])
    if (Number(n) >= 200) throw new Problem(429, 'This demo account has saved a lot of quizzes already.')
    await query('insert into demo_attempts (id, student_id, title, score, total, missed_words, created_at) values ($1,$2,$3,$4,$5,$6,$7)', [newId('att'), person.id, title, score, total, JSON.stringify(words), now().toISOString()])
    return json({ ok: true }, 201)
  }

  async function myAttempts(person: Person) {
    requireRole(person, 'student')
    return json({ attempts: (await attempts([person.id])).get(person.id) ?? [] })
  }

  async function liveRooms(classIds: string[]) {
    if (!classIds.length) return new Map<string, string>()
    const rows = await query<{ id: string; class_id: string }>('select id, class_id from demo_rooms where class_id = any($1) and ended_at is null', [classIds])
    return new Map(rows.map((row) => [row.class_id, row.id]))
  }

  async function studentClasses(person: Person) {
    requireRole(person, 'student')
    const rows = await query<{ id: string; subject: string; class_level: number; weekly_slot: string; max_students: number; mentor_name: string; approved: string; my_status: string | null }>(
      `select c.id, c.subject, c.class_level, c.weekly_slot, c.max_students, p.first_name as mentor_name,
         (select count(*) from demo_members m where m.class_id = c.id and m.status = 'approved')::text as approved,
         (select m.status from demo_members m where m.class_id = c.id and m.student_id = $1) as my_status
       from demo_classes c join demo_people p on p.id = c.mentor_id
       order by c.created_at desc limit 60`,
      [person.id],
    )
    const rooms = await liveRooms(rows.filter((row) => row.my_status === 'approved').map((row) => row.id))
    const classes = rows.map((row) => ({
      id: row.id, subject: row.subject, classLevel: row.class_level, weeklySlot: row.weekly_slot,
      mentorFirstName: row.mentor_name, college: '', verified: true, badge: 'Demo mentor',
      seatsLeft: row.max_students - Number(row.approved), myStatus: row.my_status, liveRoomId: rooms.get(row.id) ?? null,
    }))
    const requests = await query<{ id: string; subject: string; status: string }>("select id, subject, status from demo_requests where student_id = $1 and status = 'open' order by created_at", [person.id])
    return json({
      studentName: person.first_name,
      classLevel: person.class_level,
      myClasses: classes.filter((item) => item.myStatus),
      // Open classes for the student's own class level first.
      openClasses: classes.filter((item) => !item.myStatus).sort((a, b) => Number(b.classLevel === person.class_level) - Number(a.classLevel === person.class_level)),
      myRequests: requests,
    })
  }

  async function askToJoin(person: Person, request: Request) {
    requireRole(person, 'student')
    const { classId } = await body(request)
    const [found] = await query('select 1 from demo_classes where id = $1', [String(classId)])
    if (!found) throw new Problem(404, 'That class is gone.')
    await query(`insert into demo_members (class_id, student_id, status) values ($1, $2, 'pending') on conflict do nothing`, [String(classId), person.id])
    return json({ ok: true })
  }

  async function joinCode(person: Person, request: Request) {
    requireRole(person, 'student')
    const { code } = await body(request)
    await joinByCode(person.id, String(code ?? ''))
    return json({ ok: true })
  }

  async function answerInvite(person: Person, request: Request) {
    requireRole(person, 'student')
    const input = await body(request)
    const [invite] = await query<{ request_id: string | null }>("select request_id from demo_members where class_id = $1 and student_id = $2 and status = 'invited'", [String(input.classId), person.id])
    if (!invite) return json({ ok: true })
    if (input.accept) {
      await query("update demo_members set status = 'approved' where class_id = $1 and student_id = $2", [String(input.classId), person.id])
      if (invite.request_id) await query("update demo_requests set status = 'matched' where id = $1", [invite.request_id])
    } else {
      await query('delete from demo_members where class_id = $1 and student_id = $2', [String(input.classId), person.id])
    }
    return json({ ok: true })
  }

  async function postRequest(person: Person, request: Request) {
    requireRole(person, 'student')
    const input = await body(request)
    const chosen = subject(input.subject)
    const [open] = await query("select 1 from demo_requests where student_id = $1 and subject = $2 and status = 'open'", [person.id, chosen])
    if (!open) await query('insert into demo_requests (id, student_id, subject, class_level, created_at) values ($1,$2,$3,$4,$5)', [newId('req'), person.id, chosen, person.class_level, now().toISOString()])
    return json({ ok: true })
  }

  async function closeRequest(person: Person, request: Request) {
    requireRole(person, 'student')
    const { id } = await body(request)
    await query("update demo_requests set status = 'closed' where id = $1 and student_id = $2", [String(id), person.id])
    return json({ ok: true })
  }

  /* ---------- Mentors ---------- */

  async function ownClass(person: Person, classId: unknown) {
    const [found] = await query<{ id: string; subject: string; class_level: number }>('select id, subject, class_level from demo_classes where id = $1 and mentor_id = $2', [String(classId), person.id])
    if (!found) throw new Problem(404, 'That is not one of your classes.')
    return found
  }

  async function mentorOverview(person: Person) {
    requireRole(person, 'mentor')
    // Only students in this mentor's classes (approved), or students this mentor added.
    const students = await query<{ id: string; username: string; first_name: string; class_level: number }>(
      `select distinct p.id, p.username, p.first_name, p.class_level from demo_people p
       where p.role = 'student' and (p.created_by = $1 or exists (
         select 1 from demo_members m join demo_classes c on c.id = m.class_id where m.student_id = p.id and m.status = 'approved' and c.mentor_id = $1))
       order by p.first_name`,
      [person.id],
    )
    const byStudent = await attempts(students.map((s) => s.id))
    const sessions = await query<{ id: string; date: string; minutes: number; topic: string; student_id: string | null; source: string; attendees: string[] | string }>(
      'select id, date::text as date, minutes, topic, student_id, source, attendees from demo_sessions where mentor_id = $1 order by date desc, created_at desc',
      [person.id],
    )
    return json({
      mentorName: person.first_name,
      students: students.map((s) => ({ id: s.id, username: s.username, displayName: s.first_name, classLevel: s.class_level, attempts: byStudent.get(s.id) ?? [] })),
      sessions: sessions.map((s) => ({ id: s.id, date: s.date.slice(0, 10), minutes: s.minutes, topic: s.topic, studentId: s.student_id, source: s.source, attendees: typeof s.attendees === 'string' ? JSON.parse(s.attendees) : s.attendees })),
    })
  }

  async function addStudent(person: Person, request: Request) {
    requireRole(person, 'mentor')
    const input = await body(request)
    const name = firstName(input.displayName)
    const level = classLevel(input.classLevel)
    const username = String(input.username ?? '').trim().toLowerCase()
    const pin = String(input.pin ?? '')
    if (!/^[a-z][a-z0-9]{2,15}$/.test(username)) throw new Problem(400, 'Usernames are 3 to 16 small letters or numbers, starting with a letter.')
    if (!/^\d{6}$/.test(pin)) throw new Problem(400, 'The PIN must be 6 numbers.')
    const [taken] = await query('select 1 from demo_people where username = $1', [username])
    if (taken) throw new Problem(409, 'That username is taken. Try another.')
    const [{ n }] = await query<{ n: string }>('select count(*)::text as n from demo_people where created_by = $1', [person.id])
    if (Number(n) >= 30) throw new Problem(429, 'A demo mentor can add up to 30 students.')
    await createPerson({ role: 'student', name, level, username, pin, createdBy: person.id })
    return json({ ok: true }, 201)
  }

  async function addSession(person: Person, request: Request) {
    requireRole(person, 'mentor')
    const input = await body(request)
    const date = String(input.date ?? '')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) throw new Problem(400, 'Pick a date.')
    const minutes = Number(input.minutes)
    if (!Number.isInteger(minutes) || minutes < 5 || minutes > 600) throw new Problem(400, 'Minutes must be between 5 and 600.')
    const topic = text(input.topic, 80, 'Add a short topic.')
    let studentId: string | null = null
    if (input.studentId) {
      const overview = await (await mentorOverview(person)).json() as { students: { id: string }[] }
      if (!overview.students.some((s) => s.id === input.studentId)) throw new Problem(400, 'Pick one of your students.')
      studentId = String(input.studentId)
    }
    await query('insert into demo_sessions (id, mentor_id, date, minutes, topic, student_id, source, created_at) values ($1,$2,$3,$4,$5,$6,$7,$8)', [newId('ses'), person.id, date, minutes, topic, studentId, 'manual', now().toISOString()])
    return json({ ok: true }, 201)
  }

  async function removeSession(person: Person, request: Request) {
    requireRole(person, 'mentor')
    const { id } = await body(request)
    await query('delete from demo_sessions where id = $1 and mentor_id = $2', [String(id), person.id])
    return json({ ok: true })
  }

  async function mentorClasses(person: Person) {
    requireRole(person, 'mentor')
    const classes = await query<{ id: string; subject: string; class_level: number; weekly_slot: string; max_students: number; code: string }>(
      'select id, subject, class_level, weekly_slot, max_students, code from demo_classes where mentor_id = $1 order by created_at',
      [person.id],
    )
    const ids = classes.map((c) => c.id)
    const members = ids.length
      ? await query<{ class_id: string; id: string; first_name: string; class_level: number; status: string; request_id: string | null }>(
        'select m.class_id, p.id, p.first_name, p.class_level, m.status, m.request_id from demo_members m join demo_people p on p.id = m.student_id where m.class_id = any($1) order by m.created_at',
        [ids],
      )
      : []
    const rooms = await liveRooms(ids)
    const invitedRequests = new Set(members.filter((m) => m.status === 'invited' && m.request_id).map((m) => m.request_id))
    // Help requests show only the subject and class. Never a name.
    const requests = await query<{ id: string; subject: string; class_level: number; created_at: string }>(
      "select id, subject, class_level, created_at from demo_requests where status = 'open' order by created_at desc limit 40",
    )
    return json({
      mentorName: person.first_name,
      college: '',
      verified: true,
      badge: 'Demo mentor',
      classes: classes.map((c) => {
        const mine = members.filter((m) => m.class_id === c.id)
        const person = (m: (typeof mine)[number]) => ({ id: m.id, name: m.first_name, classLevel: m.class_level })
        return {
          id: c.id, subject: c.subject, classLevel: c.class_level, weeklySlot: c.weekly_slot, maxStudents: c.max_students, code: c.code,
          members: mine.filter((m) => m.status === 'approved').map(person),
          pending: mine.filter((m) => m.status === 'pending').map(person),
          invitedCount: mine.filter((m) => m.status === 'invited').length,
          liveRoomId: rooms.get(c.id) ?? null,
        }
      }),
      requests: requests.map((r) => ({ id: r.id, subject: r.subject, classLevel: r.class_level, createdAt: new Date(r.created_at).toISOString(), invited: invitedRequests.has(r.id) })),
    })
  }

  async function createClass(person: Person, request: Request) {
    requireRole(person, 'mentor')
    const input = await body(request)
    const chosen = subject(input.subject)
    const level = classLevel(input.classLevel)
    const slot = text(input.weeklySlot, 40, 'Say when the class meets, like "Saturdays, 10 AM".')
    const max = Number(input.maxStudents)
    if (!Number.isInteger(max) || max < 1 || max > 12) throw new Problem(400, 'A class can have 1 to 12 students.')
    const [{ n }] = await query<{ n: string }>('select count(*)::text as n from demo_classes where mentor_id = $1', [person.id])
    if (Number(n) >= 10) throw new Problem(429, 'A demo mentor can make up to 10 classes.')
    for (let i = 0; i < 10; i += 1) {
      const code = Array.from({ length: 6 }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join('')
      const [taken] = await query('select 1 from demo_classes where code = $1', [code])
      if (taken) continue
      await query('insert into demo_classes (id, mentor_id, subject, class_level, weekly_slot, max_students, code, created_at) values ($1,$2,$3,$4,$5,$6,$7,$8)', [newId('cls'), person.id, chosen, level, slot, max, code, now().toISOString()])
      return json({ ok: true }, 201)
    }
    throw new Problem(500, 'Could not make a class code. Try again.')
  }

  async function answerJoin(person: Person, request: Request) {
    requireRole(person, 'mentor')
    const input = await body(request)
    await ownClass(person, input.classId)
    if (input.approve) {
      const [cls] = await query<{ max_students: number; approved: string }>(
        "select c.max_students, (select count(*) from demo_members m where m.class_id = c.id and m.status = 'approved')::text as approved from demo_classes c where c.id = $1",
        [String(input.classId)],
      )
      if (Number(cls.approved) >= cls.max_students) throw new Problem(409, 'This class is full.')
      await query("update demo_members set status = 'approved' where class_id = $1 and student_id = $2 and status = 'pending'", [String(input.classId), String(input.studentId)])
    } else {
      await query("delete from demo_members where class_id = $1 and student_id = $2 and status = 'pending'", [String(input.classId), String(input.studentId)])
    }
    return json({ ok: true })
  }

  async function invite(person: Person, request: Request) {
    requireRole(person, 'mentor')
    const input = await body(request)
    const cls = await ownClass(person, input.classId)
    const [req] = await query<{ id: string; student_id: string; subject: string; class_level: number }>("select id, student_id, subject, class_level from demo_requests where id = $1 and status = 'open'", [String(input.requestId)])
    if (!req) throw new Problem(404, 'This request is closed.')
    if (req.subject !== cls.subject || req.class_level !== cls.class_level) throw new Problem(400, 'Invite students to a class with the same subject and class.')
    await query("insert into demo_members (class_id, student_id, status, request_id) values ($1, $2, 'invited', $3) on conflict do nothing", [cls.id, req.student_id, req.id])
    return json({ ok: true })
  }

  async function startLive(person: Person, request: Request) {
    requireRole(person, 'mentor')
    const { classId } = await body(request)
    const cls = await ownClass(person, classId)
    const [running] = await query<{ id: string }>('select id from demo_rooms where class_id = $1 and ended_at is null', [cls.id])
    if (running) return json({ roomId: running.id })
    const id = newId('room')
    await query('insert into demo_rooms (id, class_id, started_at) values ($1, $2, $3)', [id, cls.id, now().toISOString()])
    return json({ roomId: id }, 201)
  }

  /* ---------- Live classes ---------- */

  async function roomFor(person: Person, roomId: string) {
    const [room] = await query<{ id: string; class_id: string; started_at: string; ended_at: string | null; mentor_id: string; mentor_name: string; subject: string; class_level: number }>(
      `select r.id, r.class_id, r.started_at, r.ended_at, c.mentor_id, p.first_name as mentor_name, c.subject, c.class_level
       from demo_rooms r join demo_classes c on c.id = r.class_id join demo_people p on p.id = c.mentor_id where r.id = $1`,
      [roomId],
    )
    if (!room) throw new Problem(404, 'This live class is not running.')
    const members = await query<{ id: string; first_name: string }>(
      "select p.id, p.first_name from demo_members m join demo_people p on p.id = m.student_id where m.class_id = $1 and m.status = 'approved'",
      [room.class_id],
    )
    // Only the mentor and the approved students of this class can get in.
    if (room.mentor_id !== person.id && !members.some((m) => m.id === person.id)) throw new Problem(403, 'Only the mentor and students of this class can join.')
    return { room, members }
  }

  async function getRoom(person: Person, roomId: string) {
    const { room, members } = await roomFor(person, roomId)
    return json({
      id: room.id, title: `${room.subject} · Class ${room.class_level}`, mentorId: room.mentor_id,
      names: [[room.mentor_id, room.mentor_name], ...members.map((m) => [m.id, m.first_name])],
      ended: Boolean(room.ended_at),
    })
  }

  async function heartbeat(person: Person, roomId: string) {
    const { room } = await roomFor(person, roomId)
    if (room.ended_at) return json({ ended: true })
    const at = now().toISOString()
    await query(
      `insert into demo_room_presence (room_id, person_id, first_seen, last_seen) values ($1, $2, $3, $3)
       on conflict (room_id, person_id) do update set last_seen = $3`,
      [roomId, person.id, at],
    )
    return json({ ended: false })
  }

  async function endRoom(person: Person, roomId: string) {
    const { room, members } = await roomFor(person, roomId)
    if (room.mentor_id !== person.id) throw new Problem(403, 'Only the mentor can end the class.')
    const ended = now()
    if (!room.ended_at) await query('update demo_rooms set ended_at = $2 where id = $1', [roomId, ended.toISOString()])
    else return json({ saved: false, minutes: 0, attendees: 0, note: 'This class had already ended.' })
    // The server's own record of who was here, from the heartbeats every few seconds.
    const presence = await query<{ person_id: string; first_seen: string; last_seen: string }>(
      'select person_id, first_seen, last_seen from demo_room_presence where room_id = $1 and person_id <> $2',
      [roomId, person.id],
    )
    const students = presence.filter((p) => members.some((m) => m.id === p.person_id))
    if (!students.length) return json({ saved: false, minutes: 0, attendees: 0, note: 'Nobody joined, so no hours were saved. A live class only counts when students come.' })
    const start = Math.min(...students.map((p) => new Date(p.first_seen).getTime()))
    const end = Math.min(ended.getTime(), Math.max(...students.map((p) => new Date(p.last_seen).getTime() + 15000)))
    const minutes = Math.max(1, Math.ceil((end - start) / 60000))
    const names = students.map((p) => members.find((m) => m.id === p.person_id)?.first_name ?? 'Student')
    const localDate = new Date(ended.getTime() + 330 * 60000).toISOString().slice(0, 10)
    await query(
      'insert into demo_sessions (id, mentor_id, date, minutes, topic, student_id, source, attendees, room_id, created_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
      [newId('ses'), person.id, localDate, minutes, `Live class: ${room.subject} · Class ${room.class_level}`, students.length === 1 ? students[0].person_id : null, 'live', JSON.stringify(names), roomId, ended.toISOString()],
    )
    await query('delete from demo_signals where room_id = $1', [roomId])
    return json({ saved: true, minutes, attendees: students.length, note: 'It is in Sessions & hours and on the certificate, counted by the server from when students were in the room.' })
  }

  async function sendSignals(person: Person, roomId: string, request: Request) {
    const { room } = await roomFor(person, roomId)
    if (room.ended_at) return json({ ended: true })
    const input = await body(request)
    const signals = Array.isArray(input.signals) ? input.signals.slice(0, 40) : []
    for (const signal of signals) {
      if (!signal || typeof signal !== 'object') continue
      const item = signal as Record<string, unknown>
      // Nobody can speak for someone else, and only the mentor can end the class or mute people.
      if (item.from !== person.id) throw new Problem(403, 'Wrong sender.')
      if ((item.type === 'end' || item.type === 'mute' || item.type === 'board') && room.mentor_id !== person.id) throw new Problem(403, 'Only the mentor can do that.')
      if (JSON.stringify(item).length > 20_000) throw new Problem(413, 'That message is too big.')
      await query('insert into demo_signals (room_id, from_id, body) values ($1, $2, $3)', [roomId, person.id, JSON.stringify(item)])
    }
    return json({ ended: false })
  }

  async function readSignals(person: Person, roomId: string, url: URL) {
    const { room } = await roomFor(person, roomId)
    const after = Number(url.searchParams.get('after') ?? '0')
    if (url.searchParams.get('start') === '1') {
      // New arrivals start from now, so they do not replay old set-up messages.
      const [last] = await query<{ id: string }>('select coalesce(max(id), 0)::text as id from demo_signals where room_id = $1', [roomId])
      return json({ signals: [], last: Number(last?.id ?? 0), ended: Boolean(room.ended_at) })
    }
    const rows = await query<{ id: string; body: unknown }>(
      'select id::text as id, body from demo_signals where room_id = $1 and id > $2 and from_id <> $3 order by id limit 200',
      [roomId, Number.isFinite(after) ? after : 0, person.id],
    )
    return json({ signals: rows.map((row) => (typeof row.body === 'string' ? JSON.parse(row.body) : row.body)), last: rows.length ? Number(rows[rows.length - 1].id) : after, ended: Boolean(room.ended_at) })
  }

  /** Routes one request. Paths are /api/demo/... */
  async function handle(request: Request): Promise<Response> {
    const url = new URL(request.url)
    const path = url.pathname.replace(/^\/api\/demo/, '') || '/'
    const method = request.method
    try {
      if (method === 'POST' && path === '/accounts') return await createAccount(request)
      if (method === 'POST' && path === '/login') return await login(request)
      if (method === 'POST' && path === '/logout') return await logout(request)
      const person = await me(request)
      if (method === 'GET' && path === '/me') return json({ person: publicPerson(person) })
      if (method === 'POST' && path === '/me/delete') return await deleteAccount(person)
      if (method === 'GET' && path === '/student/attempts') return await myAttempts(person)
      if (method === 'POST' && path === '/student/attempts') return await saveAttempt(person, request)
      if (method === 'GET' && path === '/student/classes') return await studentClasses(person)
      if (method === 'POST' && path === '/student/ask') return await askToJoin(person, request)
      if (method === 'POST' && path === '/student/join-code') return await joinCode(person, request)
      if (method === 'POST' && path === '/student/answer-invite') return await answerInvite(person, request)
      if (method === 'POST' && path === '/student/requests') return await postRequest(person, request)
      if (method === 'POST' && path === '/student/requests/close') return await closeRequest(person, request)
      if (method === 'GET' && path === '/mentor/overview') return await mentorOverview(person)
      if (method === 'POST' && path === '/mentor/students') return await addStudent(person, request)
      if (method === 'POST' && path === '/mentor/sessions') return await addSession(person, request)
      if (method === 'POST' && path === '/mentor/sessions/delete') return await removeSession(person, request)
      if (method === 'GET' && path === '/mentor/classes') return await mentorClasses(person)
      if (method === 'POST' && path === '/mentor/classes') return await createClass(person, request)
      if (method === 'POST' && path === '/mentor/answer-join') return await answerJoin(person, request)
      if (method === 'POST' && path === '/mentor/invite') return await invite(person, request)
      if (method === 'POST' && path === '/mentor/live/start') return await startLive(person, request)
      const live = path.match(/^\/live\/([A-Za-z0-9_-]{4,40})(\/[a-z]+)?$/)
      if (live) {
        const [, roomId, action = ''] = live
        if (method === 'GET' && action === '') return await getRoom(person, roomId)
        if (method === 'POST' && action === '/heartbeat') return await heartbeat(person, roomId)
        if (method === 'POST' && action === '/end') return await endRoom(person, roomId)
        if (method === 'POST' && action === '/signals') return await sendSignals(person, roomId, request)
        if (method === 'GET' && action === '/signals') return await readSignals(person, roomId, url)
      }
      return json({ error: 'Not found.' }, 404)
    } catch (problem) {
      if (problem instanceof Problem) return json({ error: problem.message }, problem.status)
      console.error('demo api error', problem)
      return json({ error: 'Something went wrong. Please try again.' }, 500)
    }
  }

  return { handle, cleanUp }
}
