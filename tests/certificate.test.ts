import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { MentorSession } from '../src/features/mentor/types'
import {
  buildCertificateRecord,
  countMentoredStudents,
  decodeCertificateToken,
  encodeCertificateToken,
  uniqueSubjects,
} from '../src/lib/certificate'
import { makeCertificatePdf } from '../src/lib/certificatePdf'

const sessions: MentorSession[] = [
  { id: 's1', date: '2026-11-24', minutes: 60, topic: 'Plant words and photosynthesis', studentId: 'ravi', source: 'manual' },
  { id: 's2', date: '2026-11-28', minutes: 45, topic: 'Water cycle practice', studentId: 'imran', source: 'manual' },
  { id: 's3', date: '2026-12-01', minutes: 60, topic: 'Science live class', studentId: null, source: 'live', attendees: ['Ravi', 'Asha'] },
  { id: 's4', date: '2026-12-03', minutes: 90, topic: 'Group reading session', studentId: null, source: 'manual' },
]

describe('certificate record', () => {
  it('splits verified live-class hours from hours the mentor logged', () => {
    const record = buildCertificateRecord({
      mentorName: 'Meera',
      college: 'RV College of Engineering',
      sessions,
      studentCount: 3,
      issuedAt: new Date(2026, 11, 3),
      idNonce: 'A1B2C3',
      origin: 'https://tutorbridge-demo.netlify.app',
    })
    expect(record.shortId).toBe('TB-20261203-A1B2C3')
    expect(record.totalMinutes).toBe(255)
    expect(record.verifiedMinutes).toBe(60)
    expect(record.loggedMinutes).toBe(195)
    expect(record.sessionCount).toBe(4)
    expect(record.studentCount).toBe(3) // Ravi, Imran, and Asha
    expect(record.from).toBe('2026-11-24')
    expect(record.to).toBe('2026-12-03')
    expect(record.subjects).toEqual([
      'Plant words and photosynthesis',
      'Water cycle practice',
      'Science live class',
      'Group reading session',
    ])
  })

  it('counts unique students from session ids and unnamed live-class attendees', () => {
    expect(countMentoredStudents(sessions, 99)).toBe(3)
    expect(countMentoredStudents([], 3)).toBe(3)
    expect(uniqueSubjects(sessions).length).toBe(4)
    expect(uniqueSubjects([...sessions, { ...sessions[0], id: 'dup' }])).toEqual(uniqueSubjects(sessions))
  })

  it('round-trips the details stored in the QR token', async () => {
    const record = buildCertificateRecord({
      mentorName: 'Meera',
      college: 'RV College of Engineering',
      sessions,
      studentCount: 3,
      demo: true,
      issuedAt: new Date(2026, 11, 3),
      idNonce: 'A1B2C3',
      origin: 'https://tutorbridge-demo.netlify.app',
    })
    const token = await encodeCertificateToken(record)
    const decoded = await decodeCertificateToken(token, record.origin)
    expect(decoded).toEqual({ ok: true, record })
  })

  it('does not pretend a short ID can be looked up on a server', async () => {
    const result = await decodeCertificateToken('TB-20261203-A1B2C3')
    expect(result).toEqual({ ok: false, reason: 'short-id-only' })
  })

  it('rejects a token whose checksum was changed', async () => {
    const record = buildCertificateRecord({ mentorName: 'Meera', sessions, issuedAt: new Date(2026, 11, 3), idNonce: 'A1B2C3' })
    const token = await encodeCertificateToken(record)
    const broken = token.slice(0, -1) + (token.endsWith('a') ? 'b' : 'a')
    const result = await decodeCertificateToken(broken)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.reason).toBe('checksum')
  })
})


function pdfText(doc: { output: (type: 'arraybuffer') => ArrayBuffer }): string {
  const dir = mkdtempSync(join(tmpdir(), 'tb-cert-'))
  const pdfPath = join(dir, 'cert.pdf')
  writeFileSync(pdfPath, Buffer.from(doc.output('arraybuffer')))
  const result = spawnSync('pdftotext', ['-layout', pdfPath, '-'], { encoding: 'utf8' })
  if (result.status !== 0) throw new Error(result.stderr || 'pdftotext failed')
  return result.stdout
}

describe('certificate PDF', () => {
  it('prints the required lines, a demo watermark, and keeps text inside its boxes', async () => {
    const { doc, record, blocks, pageWidth, url } = await makeCertificatePdf({
      mentorName: 'Meera',
      college: 'RV College of Engineering',
      sessions,
      studentCount: 3,
      demo: true,
      issuedAt: new Date(2026, 11, 3),
      idNonce: 'A1B2C3',
      origin: 'https://tutorbridge-demo.netlify.app',
    })
    const pdf = pdfText(doc)
    for (const snippet of [
      'CERTIFICATE OF MENTORING',
      'This is to certify that',
      'Meera',
      'RV College of Engineering',
      'Class 6',
      'government-school students',
      'TutorBridge',
      'VERIFIED LIVE CLASSES',
      'LOGGED BY MENTOR',
      'School teacher / Coordinator',
      'TB-20261203-A1B2C3',
      'Built by A Mohammad Nasir',
      'DEMO CERTIFICATE',
      'Self-reported hours are marked separately',
      'not a grade or an official award',
      '4 hours 15 minutes',
      '1 hour',
    ]) {
      expect(pdf.replace(/\s+/g, ' ')).toContain(snippet)
    }
    expect(blocks.some((block) => block.text === 'DEMO CERTIFICATE')).toBe(true)
    expect(pdf).not.toMatch(/AICTE/i)
    expect(pdf).not.toMatch(/accredited/i)
    expect(url).toContain('/verify/TB-20261203-A1B2C3')
    expect(url).toContain('p=TB1.')
    expect(record.demo).toBe(true)

    for (const block of blocks) {
      // Centered and right-aligned text is still measured by its drawn width.
      expect(block.width, block.text).toBeLessThanOrEqual(block.maxWidth + 0.6)
      expect(block.y).toBeGreaterThan(8)
      expect(block.y).toBeLessThan(210 - 7)
      if (block.x >= 0 && block.x <= pageWidth) {
        expect(block.x).toBeGreaterThanOrEqual(-1)
        expect(block.x).toBeLessThanOrEqual(pageWidth + 1)
      }
    }
  })

  it('fits a long mentor name and a long college name on the page', async () => {
    const longName = 'Lakshmi Narasimha Venkata Subramanian Reddy'
    const longCollege = 'Sri Jayachamarajendra Visvesvaraya College of Engineering and Technology, Mysuru'
    const { doc, blocks } = await makeCertificatePdf({
      mentorName: longName,
      college: longCollege,
      sessions,
      studentCount: 3,
      demo: false,
      issuedAt: new Date(2026, 11, 3),
      idNonce: 'LONG01',
      origin: 'https://tutorbridge-demo.netlify.app',
    })
    const pdf = pdfText(doc)
    expect(pdf).toContain('Lakshmi')
    expect(pdf).toContain('Jayachamarajendra')
    expect(pdf).not.toContain('DEMO CERTIFICATE')
    for (const block of blocks) {
      expect(block.width, block.text).toBeLessThanOrEqual(block.maxWidth + 0.6)
    }
  })
})
