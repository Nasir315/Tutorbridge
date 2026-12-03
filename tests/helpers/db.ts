/**
 * Runs the real migrations in PGlite (Postgres compiled to WebAssembly) with a small stand-in
 * for Supabase's auth schema, so row level security can be checked as each kind of user.
 * This is not a full Supabase stack: Auth, Realtime and Edge Functions are not exercised here.
 */
import { PGlite } from '@electric-sql/pglite'
import { readdirSync, readFileSync } from 'node:fs'
import { expect } from 'vitest'

const DIR = new URL('../../supabase/migrations/', import.meta.url)
export const MIGRATIONS = readdirSync(DIR).filter((name) => name.endsWith('.sql')).sort().map((name) => readFileSync(new URL(name, DIR), 'utf8'))

export async function freshDb(): Promise<PGlite> {
  const db = new PGlite()
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz, raw_app_meta_data jsonb not null default '{}');
    create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
    create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;
    grant usage on schema auth, public to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on functions to anon, authenticated;
  `)
  for (const sql of MIGRATIONS) await db.exec(sql)
  return db
}

export type Role = 'mentor' | 'student'

export function actor(db: PGlite) {
  async function as<T>(user: string | null, role: Role | null, sql: string, params: unknown[] = []): Promise<T[]> {
    const claims = user ? JSON.stringify({ sub: user, role: 'authenticated', app_metadata: role === 'student' ? { role: 'student' } : {} }) : ''
    return db.transaction(async (tx) => {
      await tx.query(`select set_config('request.jwt.claims', $1, true)`, [claims])
      await tx.exec(user ? 'set local role authenticated' : 'set local role anon')
      const result = await tx.query<T>(sql, params)
      return result.rows
    })
  }
  async function fails(user: string | null, role: Role | null, sql: string, params: unknown[] = []) {
    await expect(as(user, role, sql, params)).rejects.toThrow()
  }
  return { as, fails }
}
