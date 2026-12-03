import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Notice, Page } from '../components/Layout'
import { mentorLogin, mentorSignUp, studentLogin } from '../lib/backend'
import { supabaseReady } from '../lib/supabase'

type Who = 'student' | 'mentor'

export function Login() {
  const [who, setWho] = useState<Who>('student')
  return (
    <Page wide={false} right={<Link to="/demo" className="btn btn-small">Try the demo</Link>}>
      <h1 className="text-4xl font-extrabold">Log in</h1>
      {!supabaseReady && (
        <div className="mt-4">
          <Notice>Logins are not switched on for this copy of TutorBridge yet. <Link className="underline" to="/demo">Try the demo</Link> to see everything.</Notice>
        </div>
      )}
      <div className="mt-6 grid grid-cols-2 gap-3" role="tablist" aria-label="Who is logging in">
        {(['student', 'mentor'] as const).map((name) => (
          <button key={name} type="button" role="tab" aria-selected={who === name} className={`btn ${who === name ? 'btn-dark' : ''}`} onClick={() => setWho(name)}>
            {name === 'student' ? 'I’m a student' : 'I’m a mentor'}
          </button>
        ))}
      </div>
      <div className="box mt-6 p-5 lg:p-7">{who === 'student' ? <StudentForm /> : <MentorForm />}</div>
    </Page>
  )
}

function StudentForm() {
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    setBusy(true)
    try {
      await studentLogin(username, pin)
      navigate('/student')
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not log in.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="flex flex-col gap-3" onSubmit={submit}>
      <p className="font-semibold">Use the username and PIN your mentor gave you.</p>
      <label className="label" htmlFor="l-user">Username</label>
      <input id="l-user" className="field" autoCapitalize="off" autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} />
      <label className="label" htmlFor="l-pin">6-digit PIN</label>
      <input id="l-pin" className="field font-mono tracking-widest" type="password" inputMode="numeric" autoComplete="current-password" maxLength={6} value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, ''))} />
      {error && <Notice tone="error">{error}</Notice>}
      <button type="submit" className="btn btn-primary mt-2" disabled={!supabaseReady || busy || !username || pin.length !== 6}>{busy ? 'Logging in…' : 'Log in'}</button>
      <p className="text-sm text-muted">Forgot your PIN? Ask your mentor.</p>
      <Link to="/join" className="text-sm font-extrabold underline">Got a class code from your teacher? Make your account</Link>
    </form>
  )
}

function MentorForm() {
  const navigate = useNavigate()
  const [newAccount, setNewAccount] = useState(false)
  const [name, setName] = useState('')
  const [college, setCollege] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    setInfo('')
    setBusy(true)
    try {
      if (newAccount) {
        if (!name.trim()) throw new Error('Write your name.')
        if (password.length < 8) throw new Error('Use at least 8 characters for your password.')
        const result = await mentorSignUp(name, email, password, college)
        if (result === 'check-email') {
          setInfo('Check your email to confirm your account, then log in.')
          return
        }
      } else {
        await mentorLogin(email, password)
      }
      navigate('/mentor')
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not log in.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="flex flex-col gap-3" onSubmit={submit}>
      <p className="font-semibold">For college students who mentor school students.</p>
      {newAccount && (
        <>
          <label className="label" htmlFor="m-name">Your name</label>
          <input id="m-name" className="field" autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} />
          <label className="label" htmlFor="m-college">College</label>
          <input id="m-college" className="field" autoComplete="organization" maxLength={100} value={college} onChange={(event) => setCollege(event.target.value)} placeholder="e.g. RV College of Engineering" />
          <p className="text-sm text-muted">Use your college email below to get a Verified badge. Only verified mentors are shown to students.</p>
        </>
      )}
      <label className="label" htmlFor="m-email">Email</label>
      <input id="m-email" className="field" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
      <label className="label" htmlFor="m-pass">Password</label>
      <input id="m-pass" className="field" type="password" autoComplete={newAccount ? 'new-password' : 'current-password'} value={password} onChange={(event) => setPassword(event.target.value)} />
      {error && <Notice tone="error">{error}</Notice>}
      {info && <Notice>{info}</Notice>}
      <button type="submit" className="btn btn-primary mt-2" disabled={!supabaseReady || busy || !email || !password}>
        {busy ? 'Please wait…' : newAccount ? 'Make my mentor account' : 'Log in'}
      </button>
      <button type="button" className="btn" onClick={() => setNewAccount(!newAccount)}>
        {newAccount ? 'I already have an account' : 'New mentor? Make an account'}
      </button>
    </form>
  )
}
