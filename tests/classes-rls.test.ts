import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'
import { actor, freshDb } from './helpers/db'

// Aien: verified mentor (confirmed college email). Rohan: verified mentor. Vikram: mentor with a gmail address (not verified).
const AIEN = '11111111-1111-4111-8111-111111111111'
const ROHAN = '22222222-2222-4222-8222-222222222222'
const VIKRAM = '55555555-5555-4555-8555-555555555555'
const NASIR = '33333333-3333-4333-8333-333333333333'
const ASHA = '44444444-4444-4444-8444-444444444444'
const IMRAN = '66666666-6666-4666-8666-666666666666'

let db: PGlite
let as: ReturnType<typeof actor>['as']
let fails: ReturnType<typeof actor>['fails']
let science: string // Aien, Science, Class 7
let english: string // Rohan, English, Class 8
let vikramClass: string

const one = async <T>(rows: Promise<T[]>) => (await rows)[0]

beforeAll(async () => {
  db = await freshDb()
  ;({ as, fails } = actor(db))
  await db.exec(`
    insert into auth.users (id, email, email_confirmed_at, raw_app_meta_data) values
      ('${AIEN}', 'aien@rvce.ac.in', now(), '{}'), ('${ROHAN}', 'rohan@pes.edu', now(), '{}'),
      ('${VIKRAM}', 'vikram@gmail.com', now(), '{}'),
      ('${NASIR}', 'nasir7@students.tutorbridge.invalid', now(), '{"role":"student"}'),
      ('${ASHA}', 'asha8@students.tutorbridge.invalid', now(), '{"role":"student"}'),
      ('${IMRAN}', 'imran7@students.tutorbridge.invalid', now(), '{"role":"student"}');
    insert into public.mentors (id, name, college) values
      ('${AIEN}', 'Aien Rao', 'RV College of Engineering'), ('${ROHAN}', 'Rohan', 'PES University'), ('${VIKRAM}', 'Vikram', 'Somewhere');
    insert into public.students (id, mentor_id, username, display_name, class_level) values
      ('${NASIR}', '${AIEN}', 'nasir7', 'Nasir', 7), ('${ASHA}', '${ROHAN}', 'asha8', 'Asha', 8), ('${IMRAN}', '${ROHAN}', 'imran7', 'Imran', 7);
    insert into public.quiz_attempts (student_id, title, score, total, missed_words) values ('${IMRAN}', 'Water', 2, 5, '{evaporation}');
  `)
  science = (await one(as<{ id: string }>(AIEN, 'mentor', `insert into public.classes (mentor_id, subject, class_level, weekly_slot) values ($1, 'Science', 7, 'Sat 10:00 AM') returning id`, [AIEN]))).id
  english = (await one(as<{ id: string }>(ROHAN, 'mentor', `insert into public.classes (mentor_id, subject, class_level, weekly_slot, max_students) values ($1, 'English', 8, 'Sun 4:00 PM', 1) returning id`, [ROHAN]))).id
  vikramClass = (await one(as<{ id: string }>(VIKRAM, 'mentor', `insert into public.classes (mentor_id, subject, class_level, weekly_slot) values ($1, 'Maths', 7, 'Fri 5:00 PM') returning id`, [VIKRAM]))).id
}, 60_000)

describe('classes: who sees what', () => {
  it('students and strangers cannot make classes; mentors only make their own', async () => {
    await fails(NASIR, 'student', `insert into public.classes (mentor_id, subject, class_level, weekly_slot) values ($1, 'Maths', 7, 'Mon 5 PM')`, [NASIR])
    await fails(AIEN, 'mentor', `insert into public.classes (mentor_id, subject, class_level, weekly_slot) values ($1, 'Maths', 7, 'Mon 5 PM')`, [ROHAN])
    await fails(null, null, 'select * from public.classes')
  })

  it('a mentor sees only their own classes and join codes', async () => {
    const mine = await as<{ id: string }>(AIEN, 'mentor', 'select id from public.classes')
    expect(mine.map((row) => row.id)).toEqual([science])
    const codes = await as<{ class_id: string; code: string }>(AIEN, 'mentor', 'select class_id, code from public.class_codes')
    expect(codes).toHaveLength(1)
    expect(codes[0].class_id).toBe(science)
    expect(codes[0].code).toMatch(/^[A-Z2-9]{6}$/)
  })

  it('students see open classes of verified mentors only, with no join codes', async () => {
    const open = await as<{ id: string; mentor_first_name: string; college: string; seats_left: number }>(NASIR, 'student', 'select * from public.list_open_classes()')
    expect(open.map((row) => row.id).sort()).toEqual([science, english].sort())
    expect(open.find((row) => row.id === science)).toMatchObject({ mentor_first_name: 'Aien', college: 'RV College of Engineering', seats_left: 8 })
    expect(Object.keys(open[0])).not.toContain('code')
    expect(await as(NASIR, 'student', 'select * from public.class_codes')).toEqual([])
    expect(await as(NASIR, 'student', 'select * from public.classes')).toEqual([])
    // Mentors do not get the student list of classes.
    expect(await as(AIEN, 'mentor', 'select * from public.list_open_classes()')).toEqual([])
  })

  it('verification needs a confirmed email from a listed college domain', async () => {
    const check = (id: string) => db.query<{ ok: boolean }>('select public.is_verified_mentor($1) as ok', [id]).then((r) => r.rows[0].ok)
    expect(await check(AIEN)).toBe(true)
    expect(await check(ROHAN)).toBe(true)
    expect(await check(VIKRAM)).toBe(false)
    expect(await check(NASIR)).toBe(false)
    await db.query(`update auth.users set email_confirmed_at = null where id = $1`, [ROHAN])
    expect(await check(ROHAN)).toBe(false)
    await db.query(`update auth.users set email_confirmed_at = now() where id = $1`, [ROHAN])
  })
})

describe('students find mentors', () => {
  it('ask to join, then the mentor approves; students cannot approve themselves', async () => {
    expect(await one(as(NASIR, 'student', 'select public.ask_to_join($1) as s', [science]))).toEqual({ s: 'pending' })
    await as(NASIR, 'student', `update public.class_members set status = 'approved' where class_id = $1`, [science]) // no rows can be changed
    await fails(NASIR, 'student', `insert into public.class_members (class_id, student_id, status) values ($1, $2, 'approved')`, [english, NASIR])
    expect(await as(NASIR, 'student', 'select status from public.class_members where class_id = $1', [science])).toEqual([{ status: 'pending' }])
    // An unverified mentor's class cannot be asked to join.
    await fails(NASIR, 'student', 'select public.ask_to_join($1)', [vikramClass])
    // Another mentor cannot see or answer the request.
    expect(await as(ROHAN, 'mentor', 'select * from public.join_requests($1)', [science])).toEqual([])
    await fails(ROHAN, 'mentor', 'select public.answer_join_request($1, $2, true)', [science, NASIR])
    expect(await as(AIEN, 'mentor', 'select display_name, class_level from public.join_requests($1)', [science])).toEqual([{ display_name: 'Nasir', class_level: 7 }])
    await as(AIEN, 'mentor', 'select public.answer_join_request($1, $2, true)', [science, NASIR])
    expect(await as(NASIR, 'student', 'select subject, my_status, mentor_first_name from public.my_classes()')).toEqual([{ subject: 'Science', my_status: 'approved', mentor_first_name: 'Aien' }])
  })

  it('a join code lets a student in straight away, and seats are limited', async () => {
    const code = (await db.query<{ code: string }>('select code from public.class_codes where class_id = $1', [english])).rows[0].code
    await fails(ASHA, 'student', `select public.join_class_with_code('ZZZZZZ')`)
    await as(ASHA, 'student', 'select public.join_class_with_code($1)', [code.toLowerCase()])
    expect(await as(ASHA, 'student', 'select my_status from public.my_classes()')).toEqual([{ my_status: 'approved' }])
    await fails(IMRAN, 'student', 'select public.join_class_with_code($1)', [code]) // max 1 seat
    await fails(AIEN, 'mentor', 'select public.join_class_with_code($1)', [code])
  })
})

describe('mentors find students', () => {
  let request: string
  it('a student posts a request; verified mentors see subject and class only', async () => {
    request = (await one(as<{ id: string }>(IMRAN, 'student', `select public.post_help_request('Science') as id`))).id
    const seen = await as<Record<string, unknown>>(AIEN, 'mentor', 'select * from public.open_help_requests()')
    expect(seen).toHaveLength(1)
    expect(seen[0]).toMatchObject({ id: request, subject: 'Science', class_level: 7, invited: false })
    expect(Object.keys(seen[0])).not.toContain('student_id')
    expect(await as(AIEN, 'mentor', 'select * from public.help_requests')).toEqual([])
    expect(await as(VIKRAM, 'mentor', 'select * from public.open_help_requests()')).toEqual([])
    expect(await as(NASIR, 'student', 'select * from public.open_help_requests()')).toEqual([])
    expect(await as(NASIR, 'student', 'select * from public.help_requests')).toEqual([])
  })

  it('invite only into a matching class; the student accepts', async () => {
    await fails(VIKRAM, 'mentor', 'select public.invite_to_class($1, $2)', [vikramClass, request])
    await fails(ROHAN, 'mentor', 'select public.invite_to_class($1, $2)', [english, request]) // wrong subject and class
    await fails(AIEN, 'mentor', 'select public.invite_to_class($1, $2)', [english, request]) // not her class
    await as(AIEN, 'mentor', 'select public.invite_to_class($1, $2)', [science, request])
    // Invited students stay hidden from the mentor until they accept.
    expect(await as(AIEN, 'mentor', 'select id from public.students where id = $1', [IMRAN])).toEqual([])
    expect(await as(AIEN, 'mentor', 'select student_id from public.quiz_attempts where student_id = $1', [IMRAN])).toEqual([])
    expect(await as(IMRAN, 'student', 'select my_status from public.my_classes()')).toEqual([{ my_status: 'invited' }])
    await as(IMRAN, 'student', 'select public.answer_invite($1, true)', [science])
    expect(await as(IMRAN, 'student', 'select status from public.help_requests')).toEqual([{ status: 'matched' }])
    expect(await as(AIEN, 'mentor', 'select display_name from public.class_roster($1)', [science])).toEqual([{ display_name: 'Imran' }, { display_name: 'Nasir' }])
    // Now Aien can see Imran's scores, like Aien's own students.
    expect(await as(AIEN, 'mentor', 'select title from public.quiz_attempts where student_id = $1', [IMRAN])).toEqual([{ title: 'Water' }])
  })

  it('students never see other students, even classmates', async () => {
    expect(await as(NASIR, 'student', 'select username from public.students')).toEqual([{ username: 'nasir7' }])
    expect(await as(NASIR, 'student', 'select student_id from public.class_members')).toEqual([{ student_id: NASIR }])
    expect(await as(NASIR, 'student', 'select * from public.class_roster($1)', [science])).toEqual([])
    expect(await as(NASIR, 'student', 'select * from public.join_requests($1)', [science])).toEqual([])
  })
})

describe('live classes', () => {
  let room: string
  it('only the class mentor starts a live class; members see it, others do not', async () => {
    await fails(NASIR, 'student', 'select public.start_live_class($1)', [science])
    await fails(ROHAN, 'mentor', 'select public.start_live_class($1)', [science])
    room = (await one(as<{ id: string }>(AIEN, 'mentor', 'select public.start_live_class($1) as id', [science]))).id
    expect((await one(as<{ id: string }>(AIEN, 'mentor', 'select public.start_live_class($1) as id', [science]))).id).toBe(room)
    expect(await as(NASIR, 'student', 'select id from public.live_rooms')).toEqual([{ id: room }])
    expect(await as(NASIR, 'student', 'select live_room_id from public.my_classes()')).toEqual([{ live_room_id: room }])
    expect(await as(ASHA, 'student', 'select id from public.live_rooms')).toEqual([])
    expect(await as(ROHAN, 'mentor', 'select id from public.live_rooms')).toEqual([])
  })

  it('a non-member cannot join the room or its signalling channel', async () => {
    await fails(ASHA, 'student', 'select public.mark_attendance($1)', [room])
    const topic = `live:${room}`
    expect(await one(as(ASHA, 'student', 'select public.can_use_live_topic($1) as ok', [topic]))).toEqual({ ok: false })
    expect(await one(as(ROHAN, 'mentor', 'select public.can_use_live_topic($1) as ok', [topic]))).toEqual({ ok: false })
    expect(await one(as(NASIR, 'student', 'select public.can_use_live_topic($1) as ok', [topic]))).toEqual({ ok: true })
    expect(await one(as(AIEN, 'mentor', 'select public.can_use_live_topic($1) as ok', [topic]))).toEqual({ ok: true })
    expect(await one(as(AIEN, 'mentor', `select public.can_use_live_topic('live:not-a-room') as ok`))).toEqual({ ok: false })
    await fails(null, null, 'select public.can_use_live_topic($1)', [topic])
    // Names on the video tiles: only for people in the room.
    expect(await as(ASHA, 'student', 'select * from public.live_roster($1)', [room])).toEqual([])
    const names = await as<{ display_name: string; is_mentor: boolean }>(NASIR, 'student', 'select display_name, is_mentor from public.live_roster($1) order by display_name', [room])
    expect(names).toEqual([{ display_name: 'Aien', is_mentor: true }, { display_name: 'Imran', is_mentor: false }, { display_name: 'Nasir', is_mentor: false }])
  })

  it('mentors cannot write a "live" session by hand', async () => {
    await fails(AIEN, 'mentor', `insert into public.mentor_sessions (mentor_id, session_date, minutes, topic, source) values ($1, current_date, 60, 'Fake', 'live')`, [AIEN])
    await fails(AIEN, 'mentor', `insert into public.mentor_sessions (mentor_id, session_date, minutes, topic, live_room_id) values ($1, current_date, 60, 'Fake', $2)`, [AIEN, room])
  })

  it('ending the class saves a verified session with real minutes and attendance', async () => {
    await as(NASIR, 'student', 'select public.mark_attendance($1)', [room])
    await as(IMRAN, 'student', 'select public.mark_attendance($1)', [room])
    // Pretend the class has run for 50 minutes; Imran left after 20.
    await db.query(`update public.live_rooms set started_at = now() - interval '52 minutes' where id = $1`, [room])
    await db.query(`update public.live_attendance set joined_at = now() - interval '50 minutes', last_seen_at = now() where room_id = $1 and student_id = $2`, [room, NASIR])
    await db.query(`update public.live_attendance set joined_at = now() - interval '50 minutes', last_seen_at = now() - interval '31 minutes' where room_id = $1 and student_id = $2`, [room, IMRAN])
    await fails(NASIR, 'student', 'select public.end_live_class($1)', [room])
    await fails(ROHAN, 'mentor', 'select public.end_live_class($1)', [room])
    const sessionId = (await one(as<{ id: string }>(AIEN, 'mentor', 'select public.end_live_class($1) as id', [room]))).id
    expect(sessionId).toBeTruthy()
    const session = await one(as<{ minutes: number; source: string; topic: string }>(AIEN, 'mentor', 'select minutes, source, topic from public.mentor_sessions where id = $1', [sessionId]))
    expect(session).toEqual({ minutes: 50, source: 'live', topic: 'Live class: Science, Class 7' })
    const attended = await as<{ student_id: string; minutes: number }>(AIEN, 'mentor', 'select student_id, minutes from public.session_attendance order by minutes desc')
    expect(attended).toEqual([{ student_id: NASIR, minutes: 50 }, { student_id: IMRAN, minutes: 20 }])
    // The live session cannot be edited to more minutes.
    await as(AIEN, 'mentor', 'update public.mentor_sessions set minutes = 480 where id = $1', [sessionId])
    expect((await db.query('select minutes from public.mentor_sessions where id = $1', [sessionId])).rows).toEqual([{ minutes: 50 }])
    // After it ends, nobody can use the room any more.
    await fails(NASIR, 'student', 'select public.mark_attendance($1)', [room])
    expect(await one(as(NASIR, 'student', 'select public.can_use_live_topic($1) as ok', [`live:${room}`]))).toEqual({ ok: false })
    // A student only sees their own attendance.
    expect(await as(NASIR, 'student', 'select student_id from public.session_attendance')).toEqual([{ student_id: NASIR }])
  })

  it('a class nobody attended gives no hours', async () => {
    const empty = (await one(as<{ id: string }>(AIEN, 'mentor', 'select public.start_live_class($1) as id', [science]))).id
    await db.query(`update public.live_rooms set started_at = now() - interval '3 hours' where id = $1`, [empty])
    expect(await one(as(AIEN, 'mentor', 'select public.end_live_class($1) as id', [empty]))).toEqual({ id: null })
  })
})
