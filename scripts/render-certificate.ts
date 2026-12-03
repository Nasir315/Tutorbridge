/**
 * Writes sample certificate PDFs and PNG previews.
 * Usage: npx tsx scripts/render-certificate.ts [outdir]
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import type { MentorSession } from '../src/features/mentor/types'
import { makeCertificatePdf, type CertificatePdf } from '../src/lib/certificatePdf'

const outdir = process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), '../../tutorbridge-shots/certificate')
mkdirSync(outdir, { recursive: true })

const typical: MentorSession[] = [
  { id: 's1', date: '2026-11-24', minutes: 60, topic: 'Plant words and photosynthesis', studentId: 'ravi', source: 'manual' },
  { id: 's2', date: '2026-11-28', minutes: 45, topic: 'Water cycle practice', studentId: 'imran', source: 'manual' },
  { id: 's3', date: '2026-12-01', minutes: 60, topic: 'Science live class', studentId: null, source: 'live', attendees: ['Ravi', 'Asha'] },
  { id: 's4', date: '2026-12-03', minutes: 90, topic: 'Group reading session', studentId: null, source: 'manual' },
]

const variants: { slug: string; title: string; input: Parameters<typeof makeCertificatePdf>[0] }[] = [
  {
    slug: 'demo-meera',
    title: 'Demo certificate (typical demo data)',
    input: {
      mentorName: 'Meera',
      college: 'RV College of Engineering',
      sessions: typical,
      studentCount: 3,
      demo: true,
      issuedAt: new Date(2026, 11, 3),
      idNonce: 'A1B2C3',
      origin: 'https://tutorbridge-demo.netlify.app',
    },
  },
  {
    slug: 'real-arjun',
    title: 'Real-data variant (no demo watermark)',
    input: {
      mentorName: 'Arjun Rao',
      college: 'BMS College of Engineering',
      sessions: typical,
      studentCount: 3,
      demo: false,
      issuedAt: new Date(2026, 11, 3),
      idNonce: 'R7K2M9',
      origin: 'https://tutorbridge-demo.netlify.app',
    },
  },
  {
    slug: 'long-names',
    title: 'Long mentor name and long college name',
    input: {
      mentorName: 'Lakshmi Narasimha Venkata Subramanian Reddy',
      college: 'Sri Jayachamarajendra Visvesvaraya College of Engineering and Technology, Mysuru',
      sessions: typical,
      studentCount: 3,
      demo: false,
      issuedAt: new Date(2026, 11, 3),
      idNonce: 'LONG01',
      origin: 'https://tutorbridge-demo.netlify.app',
    },
  },
  {
    slug: 'self-logged-only',
    title: 'All hours self-logged, no verified live classes',
    input: {
      mentorName: 'Divya',
      college: 'PES University',
      sessions: typical.filter((session) => session.source !== 'live'),
      studentCount: 2,
      demo: false,
      issuedAt: new Date(2026, 11, 3),
      idNonce: 'SELF01',
      origin: 'https://tutorbridge-demo.netlify.app',
    },
  },
]

async function writeVariant(slug: string, built: CertificatePdf) {
  const pdfPath = join(outdir, `${slug}.pdf`)
  writeFileSync(pdfPath, Buffer.from(built.doc.output('arraybuffer')))
  const result = spawnSync('pdftoppm', ['-png', '-r', '160', pdfPath, join(outdir, slug)], { encoding: 'utf8' })
  if (result.status !== 0) {
    throw new Error(`pdftoppm failed for ${slug}: ${result.stderr}`)
  }
  console.log(`Wrote ${pdfPath}`)
}

for (const variant of variants) {
  const built = await makeCertificatePdf(variant.input)
  await writeVariant(variant.slug, built)
}
