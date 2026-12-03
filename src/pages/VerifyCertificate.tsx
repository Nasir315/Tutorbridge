import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Notice, Page } from '../components/Layout'
import {
  decodeCertificateToken,
  hoursPhrase,
  niceDate,
  periodSentence,
  type CertificateRecord,
  type DecodeResult,
} from '../lib/certificate'

export function VerifyCertificate() {
  const { '*': splat } = useParams()
  const [params] = useSearchParams()
  const token = params.get('p') || splat || ''
  const [result, setResult] = useState<DecodeResult | null>(null)

  useEffect(() => {
    let cancelled = false
    void decodeCertificateToken(token, window.location.origin).then((next) => {
      if (!cancelled) setResult(next)
    })
    return () => {
      cancelled = true
    }
  }, [token])

  return (
    <Page wide={false} right={<Link className="btn btn-small" to="/">Home</Link>}>
      <p className="label">Certificate details</p>
      <h1 className="mt-1 text-3xl font-extrabold lg:text-4xl">Read a TutorBridge certificate</h1>
      {!result && <p className="mt-6 font-semibold">Reading the certificate ID…</p>}
      {result?.ok === false && <Failed reason={result.reason} />}
      {result?.ok === true && <RecordView record={result.record} />}
    </Page>
  )
}

function Failed({ reason }: { reason: Exclude<DecodeResult, { ok: true }>['reason'] }) {
  const message =
    reason === 'empty'
      ? 'No certificate ID was found in this link.'
      : reason === 'short-id-only'
        ? 'This is only the short ID printed on the certificate. TutorBridge does not keep a copy of certificates on a server, so please scan the QR code or open the full link from the PDF to read the details.'
        : reason === 'checksum'
          ? 'This ID does not match its checksum, so the details cannot be shown. Please try the QR code or the full link on the certificate.'
          : 'This link could not be read. Please try the QR code or the full link printed on the certificate.'
  return (
    <div className="mt-6">
      <Notice tone="error">{message}</Notice>
      <p className="mt-4 text-sm font-medium text-muted">
        Certificates are made in the browser. This page only reads details encoded in the link itself. It is a convenient record, not an official check.
      </p>
    </div>
  )
}

function RecordView({ record }: { record: CertificateRecord }) {
  const rows: { label: string; value: string }[] = [
    { label: 'Certificate ID', value: record.shortId },
    { label: 'Mentor', value: record.mentorName },
    { label: 'College', value: record.college || 'Not listed' },
    { label: 'Total hours', value: hoursPhrase(record.totalMinutes) },
    { label: 'Verified live-class hours', value: hoursPhrase(record.verifiedMinutes) },
    { label: 'Hours logged by the mentor', value: hoursPhrase(record.loggedMinutes) },
    { label: 'Sessions', value: String(record.sessionCount) },
    { label: 'Students', value: String(record.studentCount) },
    { label: 'Period', value: periodSentence(record) },
    { label: 'Subjects', value: record.subjects.length ? record.subjects.join(', ') : 'No subjects listed' },
    { label: 'Issued', value: niceDate(record.issuedOn) },
  ]
  return (
    <div className="mt-6 flex flex-col gap-4">
      {record.demo && (
        <Notice>This is a demo certificate, made in the TutorBridge demo. It is not a record of real mentoring hours.</Notice>
      )}
      <section className="box overflow-hidden">
        <div className="border-b-[3px] border-ink bg-sun px-4 py-3">
          <p className="text-sm font-bold">Certificate of Mentoring</p>
          <p className="text-2xl font-extrabold">{record.mentorName}</p>
        </div>
        <dl className="divide-y-2 divide-ink">
          {rows.map((row) => (
            <div key={row.label} className="grid gap-1 px-4 py-3 sm:grid-cols-[11rem_1fr]">
              <dt className="label">{row.label}</dt>
              <dd className="font-semibold">{row.value}</dd>
            </div>
          ))}
        </dl>
      </section>
      <p className="text-sm font-medium text-muted">
        This page shows the details stored in the certificate ID. Certificates are made in the browser and TutorBridge does not keep a copy, so this is a record of what was printed, not an official check. Self-reported hours are marked separately. This is a record of time, not a grade or an official award.
      </p>
    </div>
  )
}
