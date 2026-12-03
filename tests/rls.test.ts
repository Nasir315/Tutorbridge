/**
 * Runs the real migration in PGlite (Postgres compiled to WebAssembly) with a small stand-in
 * for Supabase's auth schema, then checks the row level security rules as each kind of user.
 * This is not a full Supabase stack: Auth and Edge Functions are not exercised here.
 */
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'

const MIGRATION = readFileSync(new URL('../supabase/migrations/20261203160000_simple_schema.sql', import.meta.url), 'utf8')
const MEERA = '11111111-1111-4111-8111-111111111111'
const ROHAN = '22222222-2222-4222-8222-222222222222'
const RAVI = '33333333-3333-4333-8333-333333333333'
const ASHA = '44444444-4444-4444-8444-444444444444'

let db: PGlite

async function as<T>(user: string | null, role: 'mentor' | 'student' | null, sql: string, params: unknown[] = []): Promise<T[]> {
  const claims = user ? JSON.stringify({ sub: user, role: 'authenticated', app_metadata: role === 'student' ? { role: 'student' } : {} }) : ''
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [claims])
    await tx.exec(user ? 'set local role authenticated' : 'set local role anon')
    const result = await tx.query<T>(sql, params)
    return result.rows
  })
}

async function fails(user: string, role: 'mentor' | 'student', sql: string, params: unknown[] = []) {
  await expect(as(user, role, sql, params)).rejects.toThrow()
}

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
    create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;
    grant usage on schema auth, public to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on functions to anon, authenticated;
  `)
  await db.exec(MIGRATION)
  await db.exec(`
    insert into auth.users values ('${MEERA}'), ('${ROHAN}'), ('${RAVI}'), ('${ASHA}');
    insert into public.mentors (id, name) values ('${MEERA}', 'Meera'), ('${ROHAN}', 'Rohan');
    insert into public.students (id, mentor_id, username, display_name, class_level) values
      ('${RAVI}', '${MEERA}', 'ravi7', 'Ravi', 7), ('${ASHA}', '${ROHAN}', 'asha8', 'Asha', 8);
    insert into public.quiz_attempts (student_id, title, score, total, missed_words) values
      ('${RAVI}', 'Plants', 3, 5, '{stomata,chlorophyll}'), ('${ASHA}', 'Water', 5, 5, '{}');
    insert into public.mentor_sessions (mentor_id, student_id, session_date, minutes, topic) values
      ('${MEERA}', '${RAVI}', current_date, 60, 'Plants'), ('${ROHAN}', null, current_date, 30, 'Group');
  `)
}, 60_000)

describe('row level security', () => {
  it('anonymous visitors see nothing', async () => {
    await expect(as(null, null, 'select * from public.students')).rejects.toThrow()
    await expect(as(null, null, 'select * from public.quiz_attempts')).rejects.toThrow()
  })

  it('a student sees only their own row and scores', async () => {
    expect(await as(RAVI, 'student', 'select username from public.students')).toEqual([{ username: 'ravi7' }])
    const attempts = await as<{ student_id: string }>(RAVI, 'student', 'select student_id from public.quiz_attempts')
    expect(attempts.map((row) => row.student_id)).toEqual([RAVI])
    expect(await as(RAVI, 'student', 'select * from public.mentor_sessions')).toEqual([])
  })

  it('a student can save their own score but not one for someone else', async () => {
    await as(RAVI, 'student', `insert into public.quiz_attempts (student_id, title, score, total) values ($1, 'Heart', 4, 5)`, [RAVI])
    await fails(RAVI, 'student', `insert into public.quiz_attempts (student_id, title, score, total) values ($1, 'Fake', 5, 5)`, [ASHA])
  })

  it('a student cannot become a mentor or add students', async () => {
    await fails(RAVI, 'student', `insert into public.mentors (id, name) values ($1, 'Sneaky')`, [RAVI])
    await fails(RAVI, 'student', `insert into public.students (id, mentor_id, username, display_name, class_level) values ($1, $2, 'xyz1', 'X', 7)`, [RAVI, MEERA])
  })

  it('a mentor sees only their own students, scores and sessions', async () => {
    expect(await as(MEERA, 'mentor', 'select username from public.students')).toEqual([{ username: 'ravi7' }])
    const attempts = await as<{ student_id: string }>(MEERA, 'mentor', 'select student_id from public.quiz_attempts')
    expect(new Set(attempts.map((row) => row.student_id))).toEqual(new Set([RAVI]))
    expect(await as(MEERA, 'mentor', 'select topic from public.mentor_sessions')).toEqual([{ topic: 'Plants' }])
    expect(await as(MEERA, 'mentor', 'select name from public.mentors')).toEqual([{ name: 'Meera' }])
  })

  it('a mentor logs sessions only for themselves and their own students', async () => {
    await as(MEERA, 'mentor', `insert into public.mentor_sessions (mentor_id, student_id, session_date, minutes, topic) values ($1, $2, current_date, 45, 'Heart')`, [MEERA, RAVI])
    await fails(MEERA, 'mentor', `insert into public.mentor_sessions (mentor_id, student_id, session_date, minutes, topic) values ($1, $2, current_date, 45, 'Not mine')`, [MEERA, ASHA])
    await fails(MEERA, 'mentor', `insert into public.mentor_sessions (mentor_id, session_date, minutes, topic) values ($1, current_date, 45, 'As Rohan')`, [ROHAN])
    await fails(MEERA, 'mentor', `insert into public.mentor_sessions (mentor_id, session_date, minutes, topic) values ($1, current_date, 9000, 'Too long')`, [MEERA])
    await as(MEERA, 'mentor', `delete from public.mentor_sessions where mentor_id = $1`, [ROHAN])
    expect((await db.query('select count(*)::int as n from public.mentor_sessions where mentor_id = $1', [ROHAN])).rows).toEqual([{ n: 1 }])
  })

  it('a mentor cannot read or change PIN lockouts or students directly', async () => {
    await fails(MEERA, 'mentor', 'select * from public.login_guards')
    await as(MEERA, 'mentor', `update public.students set display_name = 'Changed' where id = $1`, [RAVI])
    expect((await db.query(`select display_name from public.students where id = $1`, [RAVI])).rows).toEqual([{ display_name: 'Ravi' }])
  })
})
