import { Link, Outlet, useNavigate } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { IDS, useApp } from '../state/Store.tsx'
import type { Role } from '../../supabase/functions/_shared/domain/types.ts'

function Brand() {
  return (
    <Link className="brand" to="/">
      <svg viewBox="0 0 32 32" aria-hidden="true">
        <rect width="32" height="32" rx="9" fill="#2B50E6" />
        <path d="M6 21 Q16 8 26 21" stroke="#fff" strokeWidth="3" fill="none" strokeLinecap="round" />
        <circle cx="6" cy="21" r="2.4" fill="#FFD84D" />
        <circle cx="26" cy="21" r="2.4" fill="#FFD84D" />
      </svg>
      TutorBridge
    </Link>
  )
}

const PEOPLE: Record<'student' | 'mentor' | 'guardian', { id: string; name: string }[]> = {
  student: [{ id: IDS.dev, name: 'Dev' }],
  mentor: [{ id: IDS.meera, name: 'Meera' }],
  guardian: [{ id: IDS.anita, name: 'Anita' }],
}

export function Shell() {
  const app = useApp()
  const navigate = useNavigate()
  const [install, setInstall] = useState<BeforeInstallPromptEvent | null>(null)
  const year = new Date().getFullYear()

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault()
      setInstall(event as BeforeInstallPromptEvent)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    return () => window.removeEventListener('beforeinstallprompt', onPrompt)
  }, [])

  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <div className="shell">
        <header className="topbar no-print">
          <Brand />
          <nav className="row" aria-label="Sections">
            <Link to="/privacy">{app.t('privacy')}</Link>
            {app.role ? <Link to={homeFor(app.role)}>{app.t('home')}</Link> : <Link to="/login">{app.t('login')}</Link>}
            <label className="row" style={{ alignItems: 'center', margin: 0 }}>
              <span className="muted">{app.t('language')}</span>
              <select
                aria-label={app.t('language')}
                style={{ width: 'auto' }}
                value={app.language}
                onChange={(event) => app.chooseLanguage(event.target.value === 'kn' ? 'kn' : 'en')}
              >
                <option value="en">English</option>
                <option value="kn">ಕನ್ನಡ</option>
              </select>
            </label>
            {app.role ? (
              <button className="btn ghost" type="button" onClick={() => void app.logout().then(() => navigate('/'))}>
                {app.t('logout')}
              </button>
            ) : null}
          </nav>
        </header>
        {app.demo ? (
          <div className="stack no-print" style={{ marginTop: 12 }}>
            <div className="banner" role="status">{app.t('sample')}</div>
            <div className="row" role="group" aria-label="Demo role">
              {(Object.keys(PEOPLE) as ('student' | 'mentor' | 'guardian')[]).map((role) => (
                <button
                  key={role}
                  className={`btn ${app.role === role ? 'dark' : 'ghost'}`}
                  type="button"
                  onClick={() => {
                    const person = PEOPLE[role][0]!
                    app.switchDemo(role, person.id)
                    navigate(homeFor(role))
                  }}
                >
                  {app.t(role)}
                </button>
              ))}
              <button className="btn yellow" type="button" onClick={() => { app.resetDemo(); navigate('/student') }}>
                {app.t('reset')}
              </button>
            </div>
            {app.demo && app.role && app.role !== 'admin' ? (
              <p className="muted">Viewing the sample {app.role}.</p>
            ) : null}
          </div>
        ) : null}
        {install ? (
          <button
            className="btn ghost no-print"
            style={{ marginTop: 12 }}
            type="button"
            onClick={() => void install.prompt().then(() => setInstall(null))}
          >
            {app.t('install')}
          </button>
        ) : null}
        <main id="main" style={{ marginTop: 18 }}>
          <Outlet />
        </main>
        <footer className="footer">
          <span>Built by A Mohammad Nasir · © {year}</span>
          <span>Designed to align with India's DPDP Act.</span>
        </footer>
      </div>
    </>
  )
}

function homeFor(role: Role): string {
  if (role === 'student') return '/student'
  if (role === 'mentor') return '/mentor'
  if (role === 'guardian') return '/guardian'
  return '/admin'
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
}
