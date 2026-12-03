import { PGlite } from '@electric-sql/pglite'
import { readdirSync, readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it } from 'vitest'
import { createApi, LIMITS, type Query } from '../server/demoApi'

const DIR = new URL('../netlify/database/migrations/', import.meta.url)

let db: PGlite
let clock: Date
const api = (ip = '10.0.0.1') => {
  const query: Query = async (text, params = []) => (await db.query(text, params)).rows as never
  return createApi({ query, ip, salt: 'test', now: () => clock })
}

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
  db = new PGlite()
  for (const name of readdirSync(DIR).filter((file) => file.endsWith('.sql')).sort()) await db.exec(readFileSync(new URL(name, DIR), 'utf8'))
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
    const rows = (await db.query<{ pin_hash: string }>('select pin_hash from demo_people')).rows
    expect(rows[0].pin_hash).not.toContain(asha.pin)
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
    const left = (await db.query<{ n: number }>('select (select count(*) from demo_people)::int + (select count(*) from demo_classes)::int as n')).rows[0].n
    expect(left).toBe(1)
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
