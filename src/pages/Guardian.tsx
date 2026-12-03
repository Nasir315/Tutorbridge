import { useState } from 'react'
import { CONSENT_PURPOSES } from '../../supabase/functions/_shared/domain/types.ts'
import { topicStats, useApp } from '../state/Store.tsx'
import { confirmSession, grantConsent, profileById, requestDeletion, withdrawAll } from '../state/model.ts'

export function GuardianHome() {
  const app = useApp()
  const me = app.me
  const [confirm, setConfirm] = useState<string | null>(null)
  if (!me) return null
  const children = app.db.links.filter((link) => link.guardianId === me.id).map((link) => profileById(app.db, link.studentId)).filter((item) => item !== undefined)
  return (
    <div className="stack">
      <h1>Your child</h1>
      {children.length === 0 ? <p>No child is linked yet. An admin can link you.</p> : null}
      {children.map((child) => {
        const topics = topicStats(app.db, child.id)
        return (
          <section key={child.id} className="card stack">
            <h2>{child.displayName}</h2>
            <p className="muted">Class {child.classLevel}. Account: {child.status === 'active' ? 'on' : 'waiting'}.</p>
            {topics.map((topic) => <p key={topic.name}>{topic.name}: {topic.plain}</p>)}
            <h2>Consent</h2>
            {CONSENT_PURPOSES.map((purpose) => {
              const on = app.db.consents.some((consent) => consent.guardianId === me.id && consent.studentId === child.id && consent.purpose === purpose && consent.grantedAt && !consent.withdrawnAt)
              return (
                <label key={purpose} className="row" style={{ alignItems: 'center' }}>
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={(event) => app.applyDb(grantConsent(app.db, me.id, child.id, purpose, event.target.checked))}
                  />
                  <span>{purpose}</span>
                </label>
              )
            })}
            <button className="btn ghost" type="button" onClick={() => app.applyDb(withdrawAll(app.db, me.id, child.id))}>Withdraw consent</button>
            {app.db.sessions.filter((session) => session.studentId === child.id && !session.guardianConfirmed).map((session) => (
              <button key={session.id} className="btn ghost" type="button" onClick={() => app.applyDb(confirmSession(app.db, session.id, 'guardian').db)}>
                Confirm the session on {session.startedAt.slice(0, 10)}
              </button>
            ))}
            {confirm === child.id ? (
              <button className="btn dark" type="button" onClick={() => { app.applyDb(requestDeletion(app.db, child.id)); setConfirm(null) }}>
                Yes, delete this learning account
              </button>
            ) : (
              <button className="btn ghost" type="button" onClick={() => setConfirm(child.id)}>Request deletion</button>
            )}
          </section>
        )
      })}
    </div>
  )
}
