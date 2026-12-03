import { Link, Navigate, useNavigate } from 'react-router-dom'
import type { ReactNode } from 'react'
import { useState } from 'react'
import { useApp } from '../state/Store.tsx'

export function LandingPage() {
  const app = useApp()
  const navigate = useNavigate()
  return (
    <div className="stack">
      <span className="pill">A college mentor beside a school student</span>
      <h1>Snap your textbook. Practise with your mentor.</h1>
      <p className="muted">
        TutorBridge makes a short quiz from the words on the page you photographed. It does not invent a lesson from the internet.
        Your mentor can check the quiz, see the questions you missed, and talk with you about those lines.
        There is no scoreboard and no chat between students.
      </p>
      <div className="row">
        <button className="btn primary" type="button" onClick={() => { app.enterDemo(); navigate('/student') }}>
          {app.t('tryDemo')}
        </button>
        <Link className="btn ghost" to="/login">{app.t('login')}</Link>
      </div>
      <section className="stack" aria-labelledby="how">
        <h2 id="how">How a session works</h2>
        <div className="card"><b>1. The page</b><p className="muted">The student photographs a textbook page or pastes the words. The photo is not kept.</p></div>
        <div className="card"><b>2. The quiz</b><p className="muted">Each question points at a sentence on that page. The student can ask, “Show me where.”</p></div>
        <div className="card"><b>3. The mentor</b><p className="muted">The college mentor checks the quiz, sees mistake patterns, and gets plain talking points for the next meeting.</p></div>
      </section>
      <section className="stack" aria-labelledby="safe">
        <h2 id="safe">For children and parents</h2>
        <div className="card"><b>No student email or phone</b><p className="muted">A mentor or admin creates a username and a 6-digit PIN. The account stays off until a guardian says yes.</p></div>
        <div className="card"><b>No ads, no ranking</b><p className="muted">Badges mark practice, such as finishing a quiz. They do not compare children.</p></div>
        <div className="card"><b>AI stays labelled</b><p className="muted">Quiz words and “Ask why” answers say “Written by AI”. A report button sits on each one.</p></div>
      </section>
      <p className="muted">This is a student project for Anveshana. It is a prototype, not a live school service.</p>
    </div>
  )
}

export function LoginPage() {
  const app = useApp()
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [pin, setPin] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  return (
    <div className="stack">
      <h1>{app.t('login')}</h1>
      <button className="btn primary full" type="button" onClick={() => { app.enterDemo(); navigate('/student') }}>
        {app.t('tryDemo')}
      </button>
      <p className="muted">One click. No account and no network. You can switch between a sample student, mentor, guardian, and admin.</p>
      {app.configured ? (
        <>
          <form
            className="card stack"
            onSubmit={(event) => {
              event.preventDefault()
              void app.loginStudent(username, pin).then((error) => {
                setMessage(error)
                if (!error) navigate('/student')
              })
            }}
          >
            <h2>Student</h2>
            <label>Username<input value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" /></label>
            <label>6-digit PIN<input value={pin} onChange={(event) => setPin(event.target.value)} inputMode="numeric" autoComplete="current-password" /></label>
            <button className="btn primary" type="submit">Enter</button>
          </form>
          <form
            className="card stack"
            onSubmit={(event) => {
              event.preventDefault()
              void app.loginEmail(email, password).then((error) => {
                setMessage(error)
                if (!error) navigate('/')
              })
            }}
          >
            <h2>Mentor, guardian, or admin</h2>
            <label>Email<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="username" /></label>
            <label>Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" /></label>
            <button className="btn dark" type="submit">Enter</button>
          </form>
        </>
      ) : (
        <p className="muted">Email and PIN login appear when a Supabase project is configured. The demo does not need one.</p>
      )}
      {message ? <p role="alert">{message}</p> : null}
    </div>
  )
}

export function PrivacyPage() {
  return (
    <article className="stack">
      <h1>Privacy, in plain words</h1>
      <div className="card stack">
        <h2>For students</h2>
        <p className="muted">We keep a nickname, your class, your language, and your quiz answers. We do not ask for your email, phone, address, photo, or school name. A photo of a page is used to read the words and then deleted. You can tell your mentor if an answer feels wrong.</p>
      </div>
      <div className="card stack">
        <h2>For parents</h2>
        <p className="muted">A child account does not turn on until you agree. You can take the agreement back and ask for the account to be deleted. Your child’s mentor can see progress. An admin can see names and assignments, not the textbook text. There are no ads and no third-party analytics. The app is designed to align with India's DPDP Act. That sentence is not a legal claim of compliance.</p>
      </div>
    </article>
  )
}

export function NotFoundPage() {
  return (
    <div className="stack">
      <h1>That page is not here</h1>
      <Link className="btn primary" to="/">Back to the start</Link>
    </div>
  )
}

export function RequireRole({ role, children }: { role: 'student' | 'mentor' | 'guardian' | 'admin'; children: ReactNode }) {
  const app = useApp()
  if (!app.ready) return <p>Loading…</p>
  if (!app.role) return <Navigate to="/login" replace />
  if (app.role !== role) return <Navigate to="/" replace />
  return children
}
