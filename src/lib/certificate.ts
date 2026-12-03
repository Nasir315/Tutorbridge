import { formatHours, totalMinutes, verifiedMinutes, type MentorSession } from '../features/mentor/types'

export interface CertificateInput {
  mentorName: string
  college?: string
  sessions: MentorSession[]
  /** Students on the mentor's list. Unique people in the sessions are used when that number is higher. */
  studentCount?: number
  /** When true, a clear "Demo certificate" watermark is printed. */
  demo?: boolean
  issuedAt?: Date
  /** Site origin used in the QR / verify link, e.g. https://tutorbridge-demo.netlify.app */
  origin?: string
  /** Stable suffix for tests. In the app a random one is chosen. */
  idNonce?: string
}

export interface CertificateRecord {
  version: 1
  shortId: string
  mentorName: string
  college: string
  totalMinutes: number
  verifiedMinutes: number
  loggedMinutes: number
  sessionCount: number
  studentCount: number
  from: string | null
  to: string | null
  subjects: string[]
  issuedOn: string
  demo: boolean
  origin: string
}

export interface CertificatePayload {
  v: 1
  id: string
  n: string
  c: string
  tm: number
  vm: number
  s: number
  st: number
  f: string | null
  t: string | null
  sub: string[]
  i: string
  d: 0 | 1
}

const DEFAULT_ORIGIN = 'https://tutorbridge-demo.netlify.app'

function isoDay(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function compactDay(iso: string): string {
  return iso.replace(/-/g, '')
}

function randomNonce(): string {
  const bytes = new Uint8Array(3)
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes)
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256)
  return [...bytes].map((value) => value.toString(16).padStart(2, '0')).join('').toUpperCase()
}

/** Unique students who appear in the logged sessions, or the dashboard count if none are named. */
export function countMentoredStudents(sessions: MentorSession[], fallback = 0): number {
  const ids = new Set<string>()
  const names = new Set<string>()
  for (const session of sessions) {
    if (session.studentId) ids.add(session.studentId)
    for (const name of session.attendees ?? []) {
      const clean = name.trim().toLowerCase()
      if (clean) names.add(clean)
    }
  }
  // If an attendee first name matches a student id, count that person once.
  for (const id of ids) names.delete(id.toLowerCase())
  const counted = ids.size + names.size
  return counted > 0 ? counted : fallback
}

/** Unique session topics, in the order they first appear (oldest first). */
export function uniqueSubjects(sessions: MentorSession[]): string[] {
  const seen = new Set<string>()
  const subjects: string[] = []
  const chronological = [...sessions].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
  for (const session of chronological) {
    const topic = session.topic.trim().replace(/\s+/g, ' ')
    if (!topic) continue
    const key = topic.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    subjects.push(topic)
  }
  return subjects
}

export function niceDate(iso: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })
}

export function shortDate(iso: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function hoursLabel(minutes: number): string {
  return formatHours(minutes)
}

/** A fuller phrase for the certificate, e.g. "4 hours 15 minutes". */
export function hoursPhrase(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  const hourPart = hours === 1 ? '1 hour' : hours ? `${hours} hours` : ''
  const minPart = rest === 1 ? '1 minute' : rest ? `${rest} minutes` : ''
  if (hourPart && minPart) return `${hourPart} ${minPart}`
  return hourPart || minPart || '0 minutes'
}

export function buildCertificateRecord(input: CertificateInput): CertificateRecord {
  const issued = input.issuedAt ?? new Date()
  const issuedOn = isoDay(issued)
  const dates = input.sessions.map((session) => session.date).filter(Boolean).sort()
  const total = totalMinutes(input.sessions)
  const verified = verifiedMinutes(input.sessions)
  const nonce = (input.idNonce ?? randomNonce()).replace(/[^A-Za-z0-9]/g, '').slice(0, 8).toUpperCase() || '000000'
  const shortId = `TB-${compactDay(issuedOn)}-${nonce}`
  return {
    version: 1,
    shortId,
    mentorName: input.mentorName.trim() || 'Mentor',
    college: (input.college ?? '').trim(),
    totalMinutes: total,
    verifiedMinutes: verified,
    loggedMinutes: Math.max(0, total - verified),
    sessionCount: input.sessions.length,
    studentCount: countMentoredStudents(input.sessions, input.studentCount ?? 0),
    from: dates[0] ?? null,
    to: dates[dates.length - 1] ?? null,
    subjects: uniqueSubjects(input.sessions),
    issuedOn,
    demo: Boolean(input.demo),
    origin: (input.origin ?? (typeof window !== 'undefined' ? window.location.origin : DEFAULT_ORIGIN)).replace(/\/$/, ''),
  }
}

function toPayload(record: CertificateRecord): CertificatePayload {
  return {
    v: 1,
    id: record.shortId,
    n: record.mentorName,
    c: record.college,
    tm: record.totalMinutes,
    vm: record.verifiedMinutes,
    s: record.sessionCount,
    st: record.studentCount,
    f: record.from,
    t: record.to,
    sub: record.subjects,
    i: record.issuedOn,
    d: record.demo ? 1 : 0,
  }
}

function fromPayload(payload: CertificatePayload, origin: string): CertificateRecord {
  return {
    version: 1,
    shortId: payload.id,
    mentorName: payload.n,
    college: payload.c,
    totalMinutes: payload.tm,
    verifiedMinutes: payload.vm,
    loggedMinutes: Math.max(0, payload.tm - payload.vm),
    sessionCount: payload.s,
    studentCount: payload.st,
    from: payload.f,
    to: payload.t,
    subjects: payload.sub,
    issuedOn: payload.i,
    demo: payload.d === 1,
    origin,
  }
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const value of bytes) binary += String.fromCharCode(value)
  const base64 = btoa(binary)
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function fromBase64Url(text: string): Uint8Array {
  const padded = text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4)
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text)
  if (globalThis.crypto?.subtle) {
    const hash = await crypto.subtle.digest('SHA-256', bytes)
    return [...new Uint8Array(hash)].map((value) => value.toString(16).padStart(2, '0')).join('')
  }
  const { createHash } = await import('node:crypto')
  return createHash('sha256').update(text).digest('hex')
}

/** Full token stored in the QR code: payload plus a short checksum (not a cryptographic signature). */
export async function encodeCertificateToken(record: CertificateRecord): Promise<string> {
  const json = JSON.stringify(toPayload(record))
  const body = toBase64Url(new TextEncoder().encode(json))
  const check = (await sha256Hex(body)).slice(0, 8)
  return `TB1.${body}.${check}`
}

export type DecodeResult =
  | { ok: true; record: CertificateRecord }
  | { ok: false; reason: 'empty' | 'short-id-only' | 'malformed' | 'checksum' }

export async function decodeCertificateToken(token: string, origin = DEFAULT_ORIGIN): Promise<DecodeResult> {
  const clean = token.trim()
  if (!clean) return { ok: false, reason: 'empty' }
  if (/^TB-\d{8}-[A-Z0-9]+$/i.test(clean) && !clean.includes('.')) return { ok: false, reason: 'short-id-only' }
  const parts = clean.split('.')
  if (parts.length !== 3 || parts[0] !== 'TB1' || !parts[1] || !parts[2]) return { ok: false, reason: 'malformed' }
  const expected = (await sha256Hex(parts[1])).slice(0, 8)
  if (expected.toLowerCase() !== parts[2].toLowerCase()) return { ok: false, reason: 'checksum' }
  try {
    const json = new TextDecoder().decode(fromBase64Url(parts[1]))
    const payload = JSON.parse(json) as CertificatePayload
    if (payload.v !== 1 || typeof payload.n !== 'string' || typeof payload.id !== 'string') return { ok: false, reason: 'malformed' }
    return { ok: true, record: fromPayload(payload, origin) }
  } catch {
    return { ok: false, reason: 'malformed' }
  }
}

export function verifyUrl(record: CertificateRecord, token: string): string {
  return `${record.origin}/verify/${record.shortId}?p=${token}`
}

export function periodLabel(record: CertificateRecord): string {
  if (!record.from) return 'No dates yet'
  if (record.from === record.to) return shortDate(record.from)
  return `${shortDate(record.from)} – ${shortDate(record.to!)}`
}

export function periodSentence(record: CertificateRecord): string {
  if (!record.from) return 'No sessions have been logged yet.'
  if (record.from === record.to) return `on ${niceDate(record.from)}`
  return `from ${niceDate(record.from)} to ${niceDate(record.to!)}`
}

/** Builds the PDF and starts a download in the browser. */
export async function downloadCertificate(input: CertificateInput): Promise<void> {
  const { makeCertificatePdf } = await import('./certificatePdf')
  const { record, doc } = await makeCertificatePdf(input)
  const slug = record.mentorName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'mentor'
  doc.save(`tutorbridge-hours-${slug}.pdf`)
}
