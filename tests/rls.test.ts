import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'
import { actor, freshDb } from './helpers/db'

const AIEN = '11111111-1111-4111-8111-111111111111'
const ROHAN = '22222222-2222-4222-8222-222222222222'
const NASIR = '33333333-3333-4333-8333-333333333333'
const ASHA = '44444444-4444-4444-8444-444444444444'

let db: PGlite
let as: ReturnType<typeof actor>['as']
let fails: ReturnType<typeof actor>['fails']

beforeAll(async () => {
  db = await freshDb()
  ;({ as, fails } = actor(db))
  await db.exec(`
    insert into auth.users values ('${AIEN}'), ('${ROHAN}'), ('${NASIR}'), ('${ASHA}');
    insert into public.mentors (id, name) values ('${AIEN}', 'Aien'), ('${ROHAN}', 'Rohan');
    insert into public.students (id, mentor_id, username, display_name, class_level) values
      ('${NASIR}', '${AIEN}', 'nasir7', 'Nasir', 7), ('${ASHA}', '${ROHAN}', 'asha8', 'Asha', 8);
    insert into public.quiz_attempts (student_id, title, score, total, missed_words) values
      ('${NASIR}', 'Plants', 3, 5, '{stomata,chlorophyll}'), ('${ASHA}', 'Water', 5, 5, '{}');
    insert into public.mentor_sessions (mentor_id, student_id, session_date, minutes, topic) values
      ('${AIEN}', '${NASIR}', current_date, 60, 'Plants'), ('${ROHAN}', null, current_date, 30, 'Group');
  `)
}, 60_000)

describe('row level security', () => {
  it('anonymous visitors see nothing', async () => {
    await expect(as(null, null, 'select * from public.students')).rejects.toThrow()
    await expect(as(null, null, 'select * from public.quiz_attempts')).rejects.toThrow()
  })

  it('a student sees only their own row and scores', async () => {
    expect(await as(NASIR, 'student', 'select username from public.students')).toEqual([{ username: 'nasir7' }])
    const attempts = await as<{ student_id: string }>(NASIR, 'student', 'select student_id from public.quiz_attempts')
    expect(attempts.map((row) => row.student_id)).toEqual([NASIR])
    expect(await as(NASIR, 'student', 'select * from public.mentor_sessions')).toEqual([])
  })

  it('a student can save their own score but not one for someone else', async () => {
    await as(NASIR, 'student', `insert into public.quiz_attempts (student_id, title, score, total) values ($1, 'Heart', 4, 5)`, [NASIR])
    await fails(NASIR, 'student', `insert into public.quiz_attempts (student_id, title, score, total) values ($1, 'Fake', 5, 5)`, [ASHA])
  })

  it('a student cannot become a mentor or add students', async () => {
    await fails(NASIR, 'student', `insert into public.mentors (id, name) values ($1, 'Sneaky')`, [NASIR])
    await fails(NASIR, 'student', `insert into public.students (id, mentor_id, username, display_name, class_level) values ($1, $2, 'xyz1', 'X', 7)`, [NASIR, AIEN])
  })

  it('a mentor sees only their own students, scores and sessions', async () => {
    expect(await as(AIEN, 'mentor', 'select username from public.students')).toEqual([{ username: 'nasir7' }])
    const attempts = await as<{ student_id: string }>(AIEN, 'mentor', 'select student_id from public.quiz_attempts')
    expect(new Set(attempts.map((row) => row.student_id))).toEqual(new Set([NASIR]))
    expect(await as(AIEN, 'mentor', 'select topic from public.mentor_sessions')).toEqual([{ topic: 'Plants' }])
    expect(await as(AIEN, 'mentor', 'select name from public.mentors')).toEqual([{ name: 'Aien' }])
  })

  it('a mentor logs sessions only for themselves and their own students', async () => {
    await as(AIEN, 'mentor', `insert into public.mentor_sessions (mentor_id, student_id, session_date, minutes, topic) values ($1, $2, current_date, 45, 'Heart')`, [AIEN, NASIR])
    await fails(AIEN, 'mentor', `insert into public.mentor_sessions (mentor_id, student_id, session_date, minutes, topic) values ($1, $2, current_date, 45, 'Not mine')`, [AIEN, ASHA])
    await fails(AIEN, 'mentor', `insert into public.mentor_sessions (mentor_id, session_date, minutes, topic) values ($1, current_date, 45, 'As Rohan')`, [ROHAN])
    await fails(AIEN, 'mentor', `insert into public.mentor_sessions (mentor_id, session_date, minutes, topic) values ($1, current_date, 9000, 'Too long')`, [AIEN])
    await as(AIEN, 'mentor', `delete from public.mentor_sessions where mentor_id = $1`, [ROHAN])
    expect((await db.query('select count(*)::int as n from public.mentor_sessions where mentor_id = $1', [ROHAN])).rows).toEqual([{ n: 1 }])
  })

  it('a mentor cannot read or change PIN lockouts or students directly', async () => {
    await fails(AIEN, 'mentor', 'select * from public.login_guards')
    await as(AIEN, 'mentor', `update public.students set display_name = 'Changed' where id = $1`, [NASIR])
    expect((await db.query(`select display_name from public.students where id = $1`, [NASIR])).rows).toEqual([{ display_name: 'Nasir' }])
  })
})
