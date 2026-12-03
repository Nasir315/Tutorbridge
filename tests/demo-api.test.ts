import { beforeEach, describe, expect, it } from 'vitest'
import { MemoryBlobs, withRetries } from '../server/blobStore'
import { FlakyBlobs, seeded } from './helpers/flakyBlobs'
import { createApi, LIMITS } from '../server/demoApi'

// The demo API runs on any BlobStore. Netlify Blobs in production, this in-memory one here.
let store: MemoryBlobs
let clock: Date
const api = (ip = '10.0.0.1') => createApi({ store, ip, salt: 'test', now: () => clock })
const stored = async () => JSON.parse((await store.get('state'))!.data) as { people: { pinHash: string }[]; classes: unknown[]; tokens: unknown[]; rate: Record<string, unknown> }

async function call(method: string, path: string, options: { token?: string; body?: unknown; ip?: string } = {}) {
  const response = await api(options.ip).handle(new Request(`https://demo.test/api/demo${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(options.token ? { authorization: `Bearer ${options.token}` } : {}) },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  }))
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each route returns a different shape
  return { status: response.status, data: await response.json() as Record<string, any> }
}

async function account(role: 'student' | 'mentor', firstName: string, extra: Record<string, unknown> = {}, ip = '10.0.0.1') {
  const made = await call('POST', '/accounts', { body: { role, firstName, classLevel: 7, ...extra }, ip })
  expect(made.status, JSON.stringify(made.data)).toBe(201)
  return made.data as { token: string; pin: string; person: { id: string; username: string } }
}

beforeEach(async () => {
  clock = new Date('2026-12-03T10:00:00Z')
  store = new MemoryBlobs()
})

describe('demo accounts', () => {
  it('makes a student from a first name and a class, with a username and PIN to log back in', async () => {
    const asha = await account('student', 'Asha')
    expect(asha.person.username).toMatch(/^asha\d{3}$/)
    expect(asha.pin).toMatch(/^\d{6}$/)
    const me = await call('GET', '/me', { token: asha.token })
    expect(me.data.person).toMatchObject({ firstName: 'Asha', classLevel: 7, role: 'student' })
    const again = await call('POST', '/login', { body: { username: asha.person.username, pin: asha.pin }, ip: '10.9.9.9' })
    expect(again.status).toBe(200)
    expect(again.data.token).not.toBe(asha.token)
    // Only the hash of the PIN is stored.
    const { people } = await stored()
    expect(people[0].pinHash).not.toContain(asha.pin)
    expect(JSON.stringify(await stored())).not.toContain(asha.token)
  })

  it('accepts only a short first name and a class from 6 to 10', async () => {
    for (const firstName of ['', 'A', 'Asha Kumari Devi Rao Long Name', 'asha@mail.com', '9876543210', '<b>x</b>']) {
      expect((await call('POST', '/accounts', { body: { role: 'student', firstName, classLevel: 7 } })).status).toBe(400)
    }
    expect((await call('POST', '/accounts', { body: { role: 'student', firstName: 'Ravi', classLevel: 12 } })).status).toBe(400)
    expect((await call('POST', '/accounts', { body: { role: 'admin', firstName: 'Ravi' } })).status).toBe(400)
  })

  it('limits how many accounts one network can make', async () => {
    for (let i = 0; i < LIMITS.accountsPerIpPerHour; i += 1) await account('student', 'Kid', {}, '10.1.1.1')
    expect((await call('POST', '/accounts', { body: { role: 'student', firstName: 'Kid', classLevel: 7 }, ip: '10.1.1.1' })).status).toBe(429)
    await account('student', 'Other', {}, '10.2.2.2')
  })

  it('slows down PIN guessing, per user and per network', async () => {
    const asha = await account('student', 'Asha')
    for (let i = 0; i < LIMITS.pinTriesPerUserPerHour; i += 1) {
      expect((await call('POST', '/login', { body: { username: asha.person.username, pin: '000000' }, ip: `10.6.6.${i}` })).status).toBe(401)
    }
    // Even the right PIN waits now, from any network.
    expect((await call('POST', '/login', { body: { username: asha.person.username, pin: asha.pin }, ip: '10.7.7.7' })).status).toBe(429)
    // Her own phone, with its device token, still works.
    expect((await call('GET', '/me', { token: asha.token })).status).toBe(200)

    const ravi = await account('student', 'Ravi')
    for (let i = 0; i < LIMITS.pinTriesPerIpPerQuarter; i += 1) {
      const username = i % 4 === 0 ? ravi.person.username : `nobody${i}`
      expect((await call('POST', '/login', { body: { username, pin: '000000' }, ip: '10.8.8.8' })).status).toBe(401)
    }
    expect((await call('POST', '/login', { body: { username: ravi.person.username, pin: ravi.pin }, ip: '10.8.8.8' })).status).toBe(429)
    expect((await call('POST', '/login', { body: { username: ravi.person.username, pin: ravi.pin }, ip: '10.9.9.9' })).status).toBe(200)
  })

  it('deletes everything 7 days after the account was made', async () => {
    const meera = await account('mentor', 'Meera')
    await call('POST', '/mentor/classes', { token: meera.token, body: { subject: 'Science', classLevel: 7, weeklySlot: 'Saturdays, 10 AM', maxStudents: 5 } })
    clock = new Date(clock.getTime() + 7 * 86400000 + 1000)
    expect((await call('GET', '/me', { token: meera.token })).status).toBe(401)
    await account('student', 'Next')
    const left = await stored()
    expect(left.people).toHaveLength(1)
    expect(left.classes).toHaveLength(0)
    expect(left.tokens).toHaveLength(1)
  })
})

describe('mentor and student connect through Classes', () => {
  it('a student joins with the class code and the mentor sees her real scores and missed words', async () => {
    const meera = await account('mentor', 'Meera')
    await call('POST', '/mentor/classes', { token: meera.token, body: { subject: 'Science', classLevel: 7, weeklySlot: 'Saturdays, 10 AM', maxStudents: 5 } })
    const classes = await call('GET', '/mentor/classes', { token: meera.token })
    const code = classes.data.classes[0].code
    expect(code).toMatch(/^[A-Z2-9]{6}$/)

    // Before joining, the mentor cannot see the student.
    const asha = await account('student', 'Asha')
    expect((await call('GET', '/mentor/overview', { token: meera.token })).data.students).toHaveLength(0)

    expect((await call('POST', '/student/join-code', { token: asha.token, body: { code: code.toLowerCase() } })).status).toBe(200)
    await call('POST', '/student/attempts', { token: asha.token, body: { title: 'How Plants Make Food', score: 3, total: 5, missedWords: ['stomata', 'chlorophyll'] } })
    const overview = await call('GET', '/mentor/overview', { token: meera.token })
    expect(overview.data.students).toHaveLength(1)
    expect(overview.data.students[0]).toMatchObject({ displayName: 'Asha', attempts: [{ score: 3, total: 5, missedWords: ['stomata', 'chlorophyll'] }] })

    // Another mentor sees nothing.
    const arjun = await account('mentor', 'Arjun')
    expect((await call('GET', '/mentor/overview', { token: arjun.token })).data.students).toHaveLength(0)
  })

  it('a student can sign up with the class code straight away', async () => {
    const meera = await account('mentor', 'Meera')
    await call('POST', '/mentor/classes', { token: meera.token, body: { subject: 'Maths', classLevel: 6, weeklySlot: 'Sundays', maxStudents: 3 } })
    const code = (await call('GET', '/mentor/classes', { token: meera.token })).data.classes[0].code
    await account('student', 'Imran', { classCode: code, classLevel: 6 })
    expect((await call('GET', '/mentor/classes', { token: meera.token })).data.classes[0].members.map((m: { name: string }) => m.name)).toEqual(['Imran'])
    expect((await call('POST', '/accounts', { body: { role: 'student', firstName: 'Kid', classLevel: 6, classCode: 'ZZZZZZ' } })).status).toBe(404)
  })

  it('asks to join, invites from an anonymous help request, and checks scores are sane', async () => {
    const meera = await account('mentor', 'Meera')
    await call('POST', '/mentor/classes', { token: meera.token, body: { subject: 'English', classLevel: 7, weeklySlot: 'Fridays', maxStudents: 4 } })
    const classId = (await call('GET', '/mentor/classes', { token: meera.token })).data.classes[0].id
    const ravi = await account('student', 'Ravi')
    const open = await call('GET', '/student/classes', { token: ravi.token })
    expect(open.data.openClasses[0]).toMatchObject({ mentorFirstName: 'Meera', seatsLeft: 4 })
    await call('POST', '/student/ask', { token: ravi.token, body: { classId } })
    let mine = (await call('GET', '/mentor/classes', { token: meera.token })).data.classes[0]
    expect(mine.pending.map((p: { name: string }) => p.name)).toEqual(['Ravi'])
    await call('POST', '/mentor/answer-join', { token: meera.token, body: { classId, studentId: mine.pending[0].id, approve: true } })
    mine = (await call('GET', '/mentor/classes', { token: meera.token })).data.classes[0]
    expect(mine.members).toHaveLength(1)

    const kavya = await account('student', 'Kavya')
    await call('POST', '/student/requests', { token: kavya.token, body: { subject: 'English' } })
    const requests = (await call('GET', '/mentor/classes', { token: meera.token })).data.requests
    expect(requests).toHaveLength(1)
    expect(JSON.stringify(requests)).not.toContain('Kavya')
    await call('POST', '/mentor/invite', { token: meera.token, body: { classId, requestId: requests[0].id } })
    await call('POST', '/student/answer-invite', { token: kavya.token, body: { classId, accept: true } })
    expect((await call('GET', '/mentor/overview', { token: meera.token })).data.students.map((s: { displayName: string }) => s.displayName).sort()).toEqual(['Kavya', 'Ravi'])

    expect((await call('POST', '/student/attempts', { token: ravi.token, body: { title: 'X', score: 9, total: 5 } })).status).toBe(400)
    expect((await call('POST', '/mentor/classes', { token: ravi.token, body: { subject: 'English', classLevel: 7, weeklySlot: 'x', maxStudents: 4 } })).status).toBe(403)
  })
})

describe('live classes', () => {
  it('only members get in, signals pass between them, and ending saves verified minutes from the server', async () => {
    const meera = await account('mentor', 'Meera')
    await call('POST', '/mentor/classes', { token: meera.token, body: { subject: 'Science', classLevel: 7, weeklySlot: 'Sat', maxStudents: 5 } })
    const { id: classId, code } = (await call('GET', '/mentor/classes', { token: meera.token })).data.classes[0]
    const asha = await account('student', 'Asha', { classCode: code })
    const stranger = await account('student', 'Stranger')
    const { roomId } = (await call('POST', '/mentor/live/start', { token: meera.token, body: { classId } })).data
    expect((await call('GET', '/student/classes', { token: asha.token })).data.myClasses[0].liveRoomId).toBe(roomId)

    expect((await call('GET', `/live/${roomId}`, { token: stranger.token })).status).toBe(403)
    const room = await call('GET', `/live/${roomId}`, { token: asha.token })
    expect(room.data.names).toContainEqual([meera.person.id, 'Meera'])

    const start = (await call('GET', `/live/${roomId}/signals?start=1`, { token: asha.token })).data.last
    await call('POST', `/live/${roomId}/signals`, { token: meera.token, body: { signals: [{ type: 'hello', from: meera.person.id, name: 'Meera', role: 'mentor' }] } })
    const got = await call('GET', `/live/${roomId}/signals?after=${start}`, { token: asha.token })
    expect(got.data.signals).toEqual([{ type: 'hello', from: meera.person.id, name: 'Meera', role: 'mentor' }])
    // Nobody can pretend to be someone else, and students cannot end the class.
    expect((await call('POST', `/live/${roomId}/signals`, { token: asha.token, body: { signals: [{ type: 'hello', from: meera.person.id }] } })).status).toBe(403)
    expect((await call('POST', `/live/${roomId}/signals`, { token: asha.token, body: { signals: [{ type: 'end', from: asha.person.id }] } })).status).toBe(403)
    expect((await call('POST', `/live/${roomId}/end`, { token: asha.token })).status).toBe(403)

    await call('POST', `/live/${roomId}/heartbeat`, { token: asha.token })
    clock = new Date(clock.getTime() + 20 * 60000)
    await call('POST', `/live/${roomId}/heartbeat`, { token: asha.token })
    const ended = await call('POST', `/live/${roomId}/end`, { token: meera.token })
    expect(ended.data).toMatchObject({ saved: true, attendees: 1 })
    expect(ended.data.minutes).toBeGreaterThanOrEqual(20)
    expect(ended.data.minutes).toBeLessThanOrEqual(21)
    const sessions = (await call('GET', '/mentor/overview', { token: meera.token })).data.sessions
    expect(sessions[0]).toMatchObject({ source: 'live', attendees: ['Asha'] })
    expect((await call('GET', `/live/${roomId}/signals?after=0`, { token: asha.token })).data.ended).toBe(true)
  })
})

describe('stays inside the free tier', () => {
  it('keeps every account when many people sign up at the same moment (compare-and-set retries)', async () => {
    const results = await Promise.all(Array.from({ length: 12 }, (_, i) => call('POST', '/accounts', { body: { role: 'student', firstName: `Kid${'abcdefghijkl'[i]}`, classLevel: 7 }, ip: `10.4.4.${i}` })))
    expect(results.map((r) => r.status)).toEqual(Array(12).fill(201))
    expect((await stored()).people).toHaveLength(12)
    for (const r of results) expect((await call('GET', '/me', { token: r.data.token })).status).toBe(200)
  })

  it('stops making accounts at the total cap and the daily cap', async () => {
    const small = (limits: Partial<typeof LIMITS>) => createApi({ store, ip: '10.5.5.5', salt: 'test', now: () => clock, limits })
    const make = (a: ReturnType<typeof small>) => a.handle(new Request('https://demo.test/api/demo/accounts', { method: 'POST', body: JSON.stringify({ role: 'mentor', firstName: 'Meera' }) }))
    const full = small({ maxPeople: 3, accountsPerIpPerHour: 100 })
    for (let i = 0; i < 3; i += 1) expect((await make(full)).status).toBe(201)
    expect((await make(full)).status).toBe(503)
    // Expired accounts free their place again.
    clock = new Date(clock.getTime() + 8 * 86400000)
    expect((await make(full)).status).toBe(201)
    const daily = small({ accountsPerDay: 1, accountsPerIpPerHour: 100 })
    expect((await make(daily)).status).toBe(429)
  })

  it('refuses big request bodies and caps what one account can save', async () => {
    const asha = await account('student', 'Asha')
    const big = await call('POST', '/student/attempts', { token: asha.token, body: { title: 'x'.repeat(20_000), score: 1, total: 2 } })
    expect(big.status).toBe(413)
    for (let i = 0; i < LIMITS.attemptsPerStudent; i += 1) expect((await call('POST', '/student/attempts', { token: asha.token, body: { title: 'Quiz', score: 1, total: 2 } })).status).toBe(201)
    expect((await call('POST', '/student/attempts', { token: asha.token, body: { title: 'Quiz', score: 1, total: 2 } })).status).toBe(429)
  })

  it('keeps only a few device tokens per person and forgets made-up usernames', async () => {
    const asha = await account('student', 'Asha')
    for (let i = 0; i < 10; i += 1) await call('POST', '/login', { body: { username: asha.person.username, pin: asha.pin }, ip: `10.3.3.${i}` })
    expect((await stored()).tokens).toHaveLength(LIMITS.tokensPerPerson)
    for (let i = 0; i < 5; i += 1) await call('POST', '/login', { body: { username: `nobody${i}`, pin: '000000' }, ip: '10.3.3.99' })
    expect(Object.keys((await stored()).rate).filter((bucket) => bucket.startsWith('pin-user:nobody'))).toEqual([])
  })

  it('needs no scheduled cleanup: expired demo data goes away on the next use, live-class values too', async () => {
    const meera = await account('mentor', 'Meera')
    await call('POST', '/mentor/classes', { token: meera.token, body: { subject: 'Science', classLevel: 7, weeklySlot: 'Sat', maxStudents: 5 } })
    const classId = (await call('GET', '/mentor/classes', { token: meera.token })).data.classes[0].id
    const { roomId } = (await call('POST', '/mentor/live/start', { token: meera.token, body: { classId } })).data
    expect(store.keys()).toContain(`room/${roomId}`)
    clock = new Date(clock.getTime() + 8 * 86400000)
    await account('student', 'Next')
    expect(store.keys().sort()).toEqual(['state'])
  })

  it('a live class reads and writes only that class\'s small value, and keeps every message when people write together', async () => {
    const meera = await account('mentor', 'Meera')
    await call('POST', '/mentor/classes', { token: meera.token, body: { subject: 'Science', classLevel: 7, weeklySlot: 'Sat', maxStudents: 5 } })
    const { id: classId, code } = (await call('GET', '/mentor/classes', { token: meera.token })).data.classes[0]
    const kids = await Promise.all(['Asha', 'Ravi', 'Kavya'].map((name) => account('student', name, { classCode: code })))
    const { roomId } = (await call('POST', '/mentor/live/start', { token: meera.token, body: { classId } })).data
    // A second "start" returns the same running class.
    expect((await call('POST', '/mentor/live/start', { token: meera.token, body: { classId } })).data.roomId).toBe(roomId)
    for (const kid of kids) expect((await call('GET', `/live/${roomId}`, { token: kid.token })).status).toBe(200)

    const writes = await Promise.all(kids.flatMap((kid) => Array.from({ length: 5 }, (_, n) => call('POST', `/live/${roomId}/signals`, { token: kid.token, body: { signals: [{ type: 'state', from: kid.person.id, n }] } }))))
    expect(writes.every((w) => w.status === 200)).toBe(true)
    const got = await call('GET', `/live/${roomId}/signals?after=0`, { token: meera.token })
    expect(got.data.signals).toHaveLength(15)

    // Polling is one read of the class's value (the login is remembered between calls when a cache is passed).
    const cache = new Map()
    const polled = () => createApi({ store, ip: '10.0.0.1', salt: 'test', now: () => clock, tokenCache: cache })
    const poll = () => polled().handle(new Request(`https://demo.test/api/demo/live/${roomId}/signals?after=0`, { headers: { authorization: `Bearer ${meera.token}` } }))
    await poll()
    const before = { ...store.calls }
    expect((await poll()).status).toBe(200)
    expect(store.calls.get - before.get).toBe(1)
    expect(store.calls.set - before.set).toBe(0)
  })

  it('ends a class once, saves the hours once, and clears the live link', async () => {
    const meera = await account('mentor', 'Meera')
    await call('POST', '/mentor/classes', { token: meera.token, body: { subject: 'Maths', classLevel: 6, weeklySlot: 'Sun', maxStudents: 5 } })
    const { id: classId, code } = (await call('GET', '/mentor/classes', { token: meera.token })).data.classes[0]
    const asha = await account('student', 'Asha', { classCode: code, classLevel: 6 })
    const { roomId } = (await call('POST', '/mentor/live/start', { token: meera.token, body: { classId } })).data
    await call('GET', `/live/${roomId}`, { token: asha.token })
    await call('POST', `/live/${roomId}/heartbeat`, { token: asha.token })
    const both = await Promise.all([call('POST', `/live/${roomId}/end`, { token: meera.token }), call('POST', `/live/${roomId}/end`, { token: meera.token })])
    expect(both.map((r) => r.data.saved)).toEqual([true, true])
    expect(both[0].data).toEqual(both[1].data)
    const sessions = (await call('GET', '/mentor/overview', { token: meera.token })).data.sessions
    expect(sessions.filter((s: { source: string }) => s.source === 'live')).toHaveLength(1)
    expect((await call('GET', '/mentor/classes', { token: meera.token })).data.classes[0].liveRoomId).toBeNull()
    expect((await call('GET', '/student/classes', { token: asha.token })).data.myClasses[0].liveRoomId).toBeNull()
  })
})

describe('stays reliable when storage misbehaves', () => {
  /** Calls the API the way the website does: a 503 is retried a few times. */
  async function callOn(deps: { store: ReturnType<FlakyBlobs['client']>; ip?: string }, method: string, path: string, options: { token?: string; body?: unknown } = {}) {
    for (let attempt = 0; ; attempt += 1) {
      const response = await createApi({ store: deps.store, ip: deps.ip ?? '10.0.0.1', salt: 'test', now: () => clock, limits: { accountsPerIpPerHour: 1000 } }).handle(new Request(`https://demo.test/api/demo${path}`, {
        method,
        headers: { 'content-type': 'application/json', ...(options.token ? { authorization: `Bearer ${options.token}` } : {}) },
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
      }))
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each route returns a different shape
      const data = (await response.json()) as Record<string, any>
      if (response.status !== 503 || attempt >= 3) return { status: response.status, data }
    }
  }

  it('never answers 500: an unexpected storage error is a retryable 503', async () => {
    const broken: MemoryBlobs = Object.assign(new MemoryBlobs(), { get: async () => { throw new Error('boom') } })
    const response = await createApi({ store: broken, ip: '10.0.0.1', salt: 'test', now: () => clock }).handle(new Request('https://demo.test/api/demo/me', { headers: { authorization: 'Bearer x' } }))
    expect(response.status).toBe(503)
    expect(await response.json()).toMatchObject({ retryable: true, error: expect.stringContaining('busy') })
    expect(response.headers.get('retry-after')).toBeTruthy()
  })

  it('recovers when a warm function holds an expired Blobs token (the live "Token expired" 500)', async () => {
    const flaky = new FlakyBlobs()
    // How the function used to run: one client made at start-up and kept.
    const old = flaky.client()
    const meera = (await callOn({ store: old }, 'POST', '/accounts', { body: { role: 'mentor', firstName: 'Meera' } })).data
    flaky.expireTokens()
    const stale = await callOn({ store: old }, 'GET', '/me', { token: meera.token })
    expect(stale.status).toBe(503)
    // How it runs now: a new client for each request, and a failed call retried on another new client.
    const fresh = withRetries(() => flaky.client(), { baseDelayMs: 1 })
    expect((await callOn({ store: fresh }, 'GET', '/me', { token: meera.token })).status).toBe(200)
    // The token expiring in the middle of a request is also survived.
    const mid = withRetries(() => flaky.client(), { baseDelayMs: 1 })
    flaky.expireTokens()
    expect((await callOn({ store: mid }, 'GET', '/me', { token: meera.token })).status).toBe(200)
  })

  it('runs the whole sign-up, join, live class and end flow with random storage failures and concurrency', async () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const flaky = new FlakyBlobs({ failRate: 0.15, random: seeded(seed) })
      const store = withRetries(() => flaky.client(), { attempts: 6, baseDelayMs: 1 })
      const run = (method: string, path: string, options: { token?: string; body?: unknown } = {}) => callOn({ store, ip: `10.${seed}.0.1` }, method, path, options)
      const ok = async (promise: ReturnType<typeof run>) => {
        const result = await promise
        expect(result.status, JSON.stringify(result.data)).toBeLessThan(300)
        return result.data
      }

      const meera = await ok(run('POST', '/accounts', { body: { role: 'mentor', firstName: 'Meera' } }))
      await ok(run('POST', '/mentor/classes', { token: meera.token, body: { subject: 'Maths', classLevel: 6, weeklySlot: 'Sun', maxStudents: 8 } }))
      const { id: classId, code } = (await ok(run('GET', '/mentor/classes', { token: meera.token }))).classes[0]
      // Eight students sign up and join at the same moment.
      const students = await Promise.all(Array.from({ length: 8 }, (_, i) => ok(run('POST', '/accounts', { body: { role: 'student', firstName: `Kid${'abcdefgh'[i]}`, classLevel: 6, classCode: code } }))))
      const { roomId } = await ok(run('POST', '/mentor/live/start', { token: meera.token, body: { classId } }))
      await Promise.all(students.map((kid) => ok(run('POST', `/live/${roomId}/heartbeat`, { token: kid.token }))))
      await Promise.all(students.slice(0, 3).map((kid) => ok(run('GET', `/live/${roomId}/signals?after=0`, { token: kid.token }))))
      clock = new Date(clock.getTime() + 10 * 60000)
      await Promise.all(students.map((kid) => ok(run('POST', `/live/${roomId}/heartbeat`, { token: kid.token }))))
      // The mentor taps End class three times, two at once and one later (as a retry would).
      const ends = await Promise.all([ok(run('POST', `/live/${roomId}/end`, { token: meera.token })), ok(run('POST', `/live/${roomId}/end`, { token: meera.token }))])
      ends.push(await ok(run('POST', `/live/${roomId}/end`, { token: meera.token })))
      for (const result of ends) expect(result).toMatchObject({ saved: true, attendees: 8 })
      expect(new Set(ends.map((r) => r.minutes)).size).toBe(1)

      const overview = await ok(run('GET', '/mentor/overview', { token: meera.token }))
      expect(overview.sessions.filter((x: { source: string }) => x.source === 'live')).toHaveLength(1)
      expect((await ok(run('GET', '/mentor/classes', { token: meera.token }))).classes[0].liveRoomId).toBeNull()
      expect(flaky.failures, `seed ${seed} should have injected faults`).toBeGreaterThan(0)
    }
  })

  it('keeps every account when many people sign up at once on a store with stale reads', async () => {
    const flaky = new FlakyBlobs({ staleRate: 0.4, random: seeded(9) })
    const store = withRetries(() => flaky.client(), { baseDelayMs: 1 })
    const results = await Promise.all(Array.from({ length: 15 }, (_, i) => callOn({ store, ip: `10.8.0.${i}` }, 'POST', '/accounts', { body: { role: 'student', firstName: `Kid${'abcdefghijklmno'[i]}`, classLevel: 7 } })))
    expect(results.map((r) => r.status)).toEqual(Array(15).fill(201))
    const state = JSON.parse((await flaky.backing.get('state'))!.data) as { people: unknown[] }
    expect(state.people).toHaveLength(15)
  })

  it('does not turn a student away when the read is a moment behind (new class, new account)', async () => {
    for (const seed of [11, 12, 13, 14]) {
      const flaky = new FlakyBlobs({ staleRate: 0.5, random: seeded(seed) })
      const store = withRetries(() => flaky.client(), { baseDelayMs: 1 })
      const run = (method: string, path: string, options: { token?: string; body?: unknown } = {}) => callOn({ store, ip: `10.${seed}.1.1` }, method, path, options)
      const meera = (await run('POST', '/accounts', { body: { role: 'mentor', firstName: 'Meera' } })).data
      await run('POST', '/mentor/classes', { token: meera.token, body: { subject: 'Maths', classLevel: 6, weeklySlot: 'Sun', maxStudents: 8 } })
      const state = JSON.parse((await flaky.backing.get('state'))!.data) as { classes: { code: string }[] }
      const joins = await Promise.all(Array.from({ length: 4 }, (_, i) => run('POST', '/accounts', { body: { role: 'student', firstName: `Kid${'abcd'[i]}`, classLevel: 6, classCode: state.classes[0].code } })))
      expect(joins.map((r) => r.status), `seed ${seed}`).toEqual([201, 201, 201, 201])
    }
  })
})
