/**
 * Signs in as the seeded demo users and checks row access through the API.
 * Requires a running local Supabase. Reads SUPABASE_URL and SUPABASE_ANON_KEY,
 * or `supabase status -o env` when those are unset.
 */
import { execSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'

function readEnv(name) {
  if (process.env[name]) return process.env[name]
  try {
    const raw = execSync('supabase status -o env', { encoding: 'utf8' })
    const lines = Object.fromEntries(
      raw
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line.includes('='))
        .map((line) => {
          const index = line.indexOf('=')
          return [line.slice(0, index), line.slice(index + 1).replace(/^"|"$/g, '')]
        }),
    )
    if (name === 'SUPABASE_URL') return lines.API_URL || lines.SUPABASE_URL
    if (name === 'SUPABASE_ANON_KEY') return lines.ANON_KEY || lines.SUPABASE_ANON_KEY
  } catch {
    return undefined
  }
  return undefined
}

const url = readEnv('SUPABASE_URL')
const anonKey = readEnv('SUPABASE_ANON_KEY')
if (!url || !anonKey) {
  console.error('Supabase is not running or the anon key is missing. Start it with `supabase start`, then run this again.')
  process.exit(1)
}

const failures = []
function check(name, ok, detail = '') {
  if (ok) console.log(`ok  ${name}`)
  else {
    console.error(`FAIL ${name} ${detail}`)
    failures.push(name)
  }
}

async function signIn(email, password) {
  const client = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await client.auth.signInWithPassword({ email, password })
  if (error || !data.session) throw new Error(`${email}: ${error?.message ?? 'no session'}`)
  return client
}

const anon = createClient(url, anonKey, { auth: { persistSession: false } })
const { data: anonProfiles, error: anonError } = await anon.from('profiles').select('id')
check('anon sees no profiles', !anonError && (anonProfiles?.length ?? 0) === 0, JSON.stringify(anonError ?? anonProfiles))

const dev = await signIn('dev@students.tutorbridge.invalid', '111111')
const asha = await signIn('asha@students.tutorbridge.invalid', '222222')
const meera = await signIn('meera@mentors.tutorbridge.invalid', 'DemoPass123')
const rohan = await signIn('rohan@mentors.tutorbridge.invalid', 'DemoPass123')
const anita = await signIn('anita@guardians.tutorbridge.invalid', 'DemoPass123')
const admin = await signIn('admin@admins.tutorbridge.invalid', 'DemoPass123')

const devPages = await dev.from('source_texts').select('student_id')
const devId = '44444444-4444-4444-8444-444444444441'
check('student reads own page', (devPages.data ?? []).every((row) => row.student_id === devId), JSON.stringify(devPages.error))

const ashaPages = await asha.from('source_texts').select('student_id')
check(
  'other student cannot read that page',
  (ashaPages.data ?? []).every((row) => row.student_id !== devId),
  JSON.stringify(ashaPages.data),
)

const meeraPages = await meera.from('source_texts').select('student_id')
check(
  'verified mentor reads only assigned students',
  (meeraPages.data ?? []).length > 0 && (meeraPages.data ?? []).every((row) => row.student_id === devId || row.student_id === '44444444-4444-4444-8444-444444444442'),
  JSON.stringify(meeraPages.data ?? meeraPages.error),
)

const rohanPages = await rohan.from('source_texts').select('id')
check('unverified mentor reads no pages', (rohanPages.data ?? []).length === 0, JSON.stringify(rohanPages.data))

const anitaPages = await anita.from('source_texts').select('student_id')
check(
  'guardian reads only linked children',
  (anitaPages.data ?? []).length > 0 && (anitaPages.data ?? []).every((row) => row.student_id === devId || row.student_id === '44444444-4444-4444-8444-444444444442'),
  JSON.stringify(anitaPages.data ?? anitaPages.error),
)

const adminPages = await admin.from('source_texts').select('id')
check('admin reads no page text', (adminPages.data ?? []).length === 0, JSON.stringify(adminPages.data))

const adminProfiles = await admin.from('profiles').select('id')
check('admin reads profiles', (adminProfiles.data ?? []).length >= 9, JSON.stringify(adminProfiles.error ?? adminProfiles.data?.length))

if (failures.length) {
  console.error(`${failures.length} RLS check(s) failed`)
  process.exit(1)
}
console.log('RLS API checks passed')
