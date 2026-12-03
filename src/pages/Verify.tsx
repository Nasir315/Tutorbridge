import { useParams } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { supabase, supabaseConfigured } from '../lib/supabaseClient.ts'
import { SAMPLE_CERT_CODE } from '../state/model.ts'
import { useApp } from '../state/Store.tsx'

interface PublicCert {
  mentorName: string
  collegeName: string
  totalHours: number
  totalSessions: number
  periodStart: string
  periodEnd: string
  signedBy: string
  code: string
  revoked: boolean
  sample: boolean
}

export function VerifyPage() {
  const { code = '' } = useParams()
  const app = useApp()
  const [remote, setRemote] = useState<PublicCert | null>(null)
  const [checked, setChecked] = useState(false)
  const local = app.db.certificates.find((item) => item.code === code && item.publicOptIn)
  const cert: PublicCert | null = local
    ? {
        mentorName: local.mentorName,
        collegeName: local.collegeName,
        totalHours: local.totalHours,
        totalSessions: local.totalSessions,
        periodStart: local.periodStart,
        periodEnd: local.periodEnd,
        signedBy: local.signedBy,
        code: local.code,
        revoked: local.revoked,
        sample: code === SAMPLE_CERT_CODE || app.demo,
      }
    : remote

  useEffect(() => {
    if (local || app.demo || !supabaseConfigured || !supabase) {
      setChecked(true)
      return
    }
    let cancel = false
    void supabase
      .from('certificates')
      .select('mentor_name, college_name, total_hours, total_sessions, period_start, period_end, signed_by, code, revoked')
      .eq('code', code)
      .eq('public_opt_in', true)
      .maybeSingle()
      .then(({ data }) => {
        if (cancel) return
        if (data) {
          setRemote({
            mentorName: String(data.mentor_name),
            collegeName: String(data.college_name),
            totalHours: Number(data.total_hours),
            totalSessions: Number(data.total_sessions),
            periodStart: String(data.period_start),
            periodEnd: String(data.period_end),
            signedBy: String(data.signed_by),
            code: String(data.code),
            revoked: Boolean(data.revoked),
            sample: false,
          })
        }
        setChecked(true)
      })
    return () => {
      cancel = true
    }
  }, [code, local, app.demo])

  if (!cert && !checked) return <p>Checking this code…</p>
  if (!cert) return <h1>That code is not public.</h1>
  return (
    <article className="stack">
      {cert.sample ? <p className="banner">Demo mode, sample data</p> : null}
      <h1>{cert.revoked ? 'Revoked' : 'Valid'}</h1>
      <p>Mentor: {cert.mentorName}</p>
      <p>College: {cert.collegeName}</p>
      <p>Counted hours: {cert.totalHours}</p>
      <p>Sessions: {cert.totalSessions}</p>
      <p>Dates: {cert.periodStart} to {cert.periodEnd}</p>
      <p>Signer: {cert.signedBy}</p>
      <p>Code: {cert.code}</p>
      <p className="muted">No student names are on this page. This check does not award activity points.</p>
    </article>
  )
}
