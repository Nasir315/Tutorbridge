import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { Notice, Page } from '../components/Layout'
import {
  createDemoAccount, deleteDemoAccount, forgetDemoAccount, demoRoomEnded, demoRoomHeartbeat, endDemoRoom, httpBus, loadDemoAccountRoom, logInDemoAccount, logOutDemoAccount,
  saveDemoAttempt, useDemoAccount, useDemoAccountMentorClasses, useDemoAccountMentorData, useDemoAccountStudentClasses, useMyDemoAttempts,
  type DemoAccountRoom, type DemoPerson,
} from '../data/demoAccounts'
import { MentorClasses } from '../features/classes/MentorClasses'
import { StudentClasses } from '../features/classes/StudentClasses'
import { LiveRoom } from '../features/live/LiveRoom'
import { MentorDashboard } from '../features/mentor/MentorDashboard'
import { MakeQuiz } from '../features/quiz/MakeQuiz'
import { QuizRunner } from '../features/quiz/QuizRunner'
import { iceServers } from '../lib/classesBackend'
import type { Quiz } from '../quiz/makeQuiz'
import { Gate } from './Classes'

const accountLink = (roomId: string) => `/try/live/${roomId}`
const homeOf = (person: DemoPerson) => (person.role === 'student' ? '/try/student' : '/try/mentor')

function daysLeft(expiresAt: string) {
  const days = Math.max(0, Math.ceil((Date.parse(expiresAt) - Date.now()) / 86400000))
  return days === 1 ? '1 day' : `${days} days`
}

/** The yellow strip on every demo-account page: who you are, and that the data is deleted after 7 days. */
function AccountBar({ person, page }: { person: DemoPerson; page: 'home' | 'classes' }) {
  const [confirming, setConfirming] = useState(false)
  const home = homeOf(person)
  return (
    <div className="mb-6 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="label inline-flex w-fit items-center gap-2 rounded-md border-2 border-ink bg-sun px-2 py-1" data-testid="account-bar">
          Demo account · {person.firstName}{person.role === 'student' ? `, Class ${person.classLevel}` : ', mentor'} · @{person.username}
        </p>
        <div className="flex flex-wrap items-center gap-4">
          {page === 'home' ? (
            <Link to={`${home}/classes`} className="btn btn-small">Classes &amp; Live Classes</Link>
          ) : (
            <Link to={home} className="inline-flex min-h-11 items-center text-sm font-extrabold underline">{person.role === 'student' ? '← Quizzes' : '← Students & sessions'}</Link>
          )}
          <button type="button" className="inline-flex min-h-11 items-center text-sm font-extrabold underline" onClick={async () => { await logOutDemoAccount(); forgetDemoAccount() }}>Log out</button>
        </div>
      </div>
      <p className="text-sm font-semibold text-muted" data-testid="demo-expiry">
        Demo data, deleted after 7 days ({daysLeft(person.expiresAt)} left). Log in on another phone or laptop with @{person.username} and your PIN.{' '}
        {confirming ? (
          <span className="inline-flex flex-wrap items-center gap-2">
            Delete everything now?
            <button type="button" className="font-extrabold text-ink underline" onClick={async () => { await deleteDemoAccount(); forgetDemoAccount() }}>Yes, delete</button>
            <button type="button" className="font-extrabold text-ink underline" onClick={() => setConfirming(false)}>No</button>
          </span>
        ) : (
          <button type="button" className="inline-block py-2 font-extrabold text-ink underline" onClick={() => setConfirming(true)}>Delete my demo data now</button>
        )}
      </p>
    </div>
  )
}

/** Shows the page only to a logged-in demo account of the right kind. */
function WithAccount({ role, children }: { role?: 'student' | 'mentor'; children: (person: DemoPerson) => ReactNode }) {
  const { person, checking } = useDemoAccount()
  // After logging out or deleting the account here, go back to the demo page, not the login page.
  const [hadPerson] = useState(() => Boolean(person))
  if (!person) {
    if (checking) return <Page><p className="font-semibold">Loading…</p></Page>
    return <Navigate to={hadPerson ? '/demo' : '/try/login'} replace />
  }
  if (role && person.role !== role) return <Navigate to={homeOf(person)} replace />
  return <>{children(person)}</>
}

const exitButton = <Link to="/demo" className="btn btn-small">Exit demo</Link>

/* ---------- Make an account ---------- */

export function TryNew({ role }: { role: 'student' | 'mentor' }) {
  const { person } = useDemoAccount()
  const [firstName, setFirstName] = useState('')
  const [classLevel, setClassLevel] = useState(7)
  const [classCode, setClassCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [made, setMade] = useState<{ person: DemoPerson; pin: string } | null>(null)
  const navigate = useNavigate()

  if (made) {
    return (
      <Page wide={false} right={exitButton}>
        <p className="label mb-2">Demo account made</p>
        <h1 className="text-3xl font-extrabold">Hi, {made.person.firstName}!</h1>
        <section className="box mt-6 bg-sun-soft p-5" aria-label="Your login">
          <p className="font-semibold">Write these down to log in on another phone or laptop. The PIN is shown only once.</p>
          <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-lg">
            <dt className="font-semibold">Username</dt>
            <dd className="font-mono font-extrabold" data-testid="new-username">{made.person.username}</dd>
            <dt className="font-semibold">PIN</dt>
            <dd className="font-mono font-extrabold tracking-widest" data-testid="new-pin">{made.pin}</dd>
          </dl>
        </section>
        <p className="mt-4 text-sm font-semibold text-muted">Demo data, deleted after 7 days. Only your first name{role === 'student' ? ' and class are' : ' is'} saved.</p>
        <button type="button" className="btn btn-primary mt-6 w-full" onClick={() => navigate(homeOf(made.person))}>
          {role === 'student' ? 'Start making quizzes' : 'Go to my students'}
        </button>
      </Page>
    )
  }

  if (person) return <Navigate to={homeOf(person)} replace />

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    const name = firstName.trim()
    if (!/^[\p{L}][\p{L} .'-]{0,18}[\p{L}.]$/u.test(name)) return setError('Type a first name or nickname, 2 to 20 letters.')
    const code = classCode.trim().toUpperCase()
    if (code && !/^[A-Z2-9]{6}$/.test(code)) return setError('A class code has 6 letters and numbers. Leave it empty if you do not have one.')
    setBusy(true)
    try {
      const result = await createDemoAccount({ role, firstName: name, ...(role === 'student' ? { classLevel, classCode: code || undefined } : {}) })
      setMade({ person: result.person, pin: result.pin })
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not make the account.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Page wide={false} right={exitButton}>
      <p className="label mb-2">Demo account · saved online for 7 days</p>
      <h1 className="text-3xl font-extrabold">{role === 'student' ? 'Make a student account' : 'Make a mentor account'}</h1>
      <p className="mt-2 font-medium">
        {role === 'student'
          ? 'Your quiz scores and classes are saved, so your mentor can see them from their own phone or laptop.'
          : 'Make classes, see the scores of students who join, and run a live class.'}
      </p>
      <form className="box mt-6 flex flex-col gap-3 p-5" onSubmit={submit}>
        <label className="label" htmlFor="try-name">First name</label>
        <input id="try-name" className="field" value={firstName} onChange={(event) => setFirstName(event.target.value)} maxLength={20} autoComplete="given-name" />
        {role === 'student' && (
          <>
            <label className="label" htmlFor="try-class">Class</label>
            <select id="try-class" className="field" value={classLevel} onChange={(event) => setClassLevel(Number(event.target.value))}>
              {[6, 7, 8, 9, 10].map((level) => <option key={level} value={level}>Class {level}</option>)}
            </select>
            <label className="label" htmlFor="try-code">Class code from your mentor (optional)</label>
            <input id="try-code" className="field font-mono uppercase tracking-widest" value={classCode} onChange={(event) => setClassCode(event.target.value)} maxLength={6} autoCapitalize="characters" autoComplete="off" />
          </>
        )}
        <p className="text-sm font-semibold text-muted">Only a first name{role === 'student' ? ' and class' : ''}. No email, phone number or surname. Demo data, deleted after 7 days.</p>
        {error && <Notice tone="error">{error}</Notice>}
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Making your account…' : 'Make my demo account'}</button>
      </form>
      <p className="mt-4 font-semibold">Made one already? <Link className="underline" to="/try/login">Log in with your username and PIN</Link>.</p>
    </Page>
  )
}

/* ---------- Log in on another device ---------- */

export function TryLogin() {
  const { person } = useDemoAccount()
  const [username, setUsername] = useState('')
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const navigate = useNavigate()
  if (person) return <Navigate to={homeOf(person)} replace />

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    if (!username.trim() || !/^\d{6}$/.test(pin)) return setError('Write your username and your 6-digit PIN.')
    setBusy(true)
    try {
      const found = await logInDemoAccount(username, pin)
      navigate(homeOf(found))
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not log in.')
      setBusy(false)
    }
  }

  return (
    <Page wide={false} right={exitButton}>
      <p className="label mb-2">Demo account</p>
      <h1 className="text-3xl font-extrabold">Log in to your demo account</h1>
      <form className="box mt-6 flex flex-col gap-3 p-5" onSubmit={submit}>
        <label className="label" htmlFor="try-user">Username</label>
        <input id="try-user" className="field" value={username} onChange={(event) => setUsername(event.target.value)} autoCapitalize="off" autoComplete="username" maxLength={20} placeholder="e.g. asha482" />
        <label className="label" htmlFor="try-pin">6-digit PIN</label>
        <input id="try-pin" className="field font-mono tracking-widest" inputMode="numeric" autoComplete="current-password" value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 6))} />
        {error && <Notice tone="error">{error}</Notice>}
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>
      </form>
      <p className="mt-4 font-semibold">No demo account yet? <Link className="underline" to="/try/student/new">Make a student account</Link> or <Link className="underline" to="/try/mentor/new">a mentor account</Link>.</p>
    </Page>
  )
}

/* ---------- Student ---------- */

export function TryStudent() {
  return <WithAccount role="student">{(person) => <StudentScreen person={person} />}</WithAccount>
}

function StudentScreen({ person }: { person: DemoPerson }) {
  const [quiz, setQuiz] = useState<Quiz | null>(null)
  const [saved, setSaved] = useState<'saving' | 'saved' | string>('saving')
  const past = useMyDemoAttempts()
  return (
    <Page right={exitButton}>
      <AccountBar person={person} page="home" />
      {quiz ? (
        <QuizRunner
          key={quiz.passage}
          quiz={quiz}
          onNewPage={() => setQuiz(null)}
          onFinish={(outcome) => {
            setSaved('saving')
            saveDemoAttempt(outcome).then(() => setSaved('saved')).catch((problem: Error) => setSaved(problem.message))
          }}
          resultsNote={
            saved === 'saving' ? <Notice>Saving your score…</Notice>
              : saved === 'saved' ? <Notice>Saved. Mentors of your classes can see this score.</Notice>
                : <Notice tone="error">{saved}</Notice>
          }
        />
      ) : (
        <>
          <MakeQuiz onReady={setQuiz} />
          {past.length > 0 && (
            <section className="box mt-6 p-5">
              <h2 className="text-xl font-extrabold">Your recent quizzes</h2>
              <ul className="mt-3 flex flex-col gap-2">
                {past.slice(0, 5).map((attempt) => (
                  <li key={attempt.id} className="flex justify-between rounded-md border-2 border-ink p-3 font-bold">
                    <span>{attempt.title}</span>
                    <span>{attempt.score} of {attempt.total}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </Page>
  )
}

export function TryStudentClasses() {
  return <WithAccount role="student">{(person) => <StudentClassesScreen person={person} />}</WithAccount>
}

function StudentClassesScreen({ person }: { person: DemoPerson }) {
  const data = useDemoAccountStudentClasses()
  return (
    <Page right={exitButton}>
      <AccountBar person={person} page="classes" />
      {data.error && <div className="mb-4"><Notice tone="error">{data.error}</Notice></div>}
      {data.loading ? <p className="font-semibold">Loading…</p> : <StudentClasses data={data} liveLink={accountLink} />}
    </Page>
  )
}

/* ---------- Mentor ---------- */

export function TryMentor() {
  return <WithAccount role="mentor">{(person) => <MentorScreen person={person} />}</WithAccount>
}

function MentorScreen({ person }: { person: DemoPerson }) {
  const data = useDemoAccountMentorData()
  return (
    <Page right={exitButton}>
      <AccountBar person={person} page="home" />
      {data.error && <div className="mb-4"><Notice tone="error">{data.error}</Notice></div>}
      {data.loading ? <p className="font-semibold">Loading…</p> : <MentorDashboard data={data} />}
    </Page>
  )
}

export function TryMentorClasses() {
  return <WithAccount role="mentor">{(person) => <MentorClassesScreen person={person} />}</WithAccount>
}

function MentorClassesScreen({ person }: { person: DemoPerson }) {
  const data = useDemoAccountMentorClasses()
  return (
    <Page right={exitButton}>
      <AccountBar person={person} page="classes" />
      {data.error && <div className="mb-4"><Notice tone="error">{data.error}</Notice></div>}
      {data.loading ? <p className="font-semibold">Loading…</p> : <MentorClasses data={data} liveLink={accountLink} />}
    </Page>
  )
}

/* ---------- Live class ---------- */

export function TryLive() {
  return <WithAccount>{(person) => <LiveScreen person={person} />}</WithAccount>
}

function LiveScreen({ person }: { person: DemoPerson }) {
  const { roomId = '' } = useParams()
  const [room, setRoom] = useState<DemoAccountRoom | null | 'loading'>('loading')
  const [problem, setProblem] = useState('')
  const back = `${homeOf(person)}/classes`
  useEffect(() => {
    let cancelled = false
    loadDemoAccountRoom(roomId)
      .then((found) => { if (!cancelled) setRoom(found) })
      .catch((error: Error) => { if (!cancelled) { setProblem(error.message); setRoom(null) } })
    return () => { cancelled = true }
  }, [roomId])
  const isStudent = person.role === 'student'
  return (
    <Page right={<Link to={back} className="btn btn-small">← Classes</Link>}>
      {room === 'loading' && <p className="font-semibold">Loading…</p>}
      {room === null && <Gate title="You cannot join this live class" text={problem || 'This link is only for the mentor and students of this class.'} back={back} />}
      {room && room !== 'loading' && room.ended && <Gate title="This live class has ended" text="The mentor can start a new one from their Classes page." back={back} />}
      {room && room !== 'loading' && !room.ended && (
        <LiveRoom
          roomId={room.id}
          title={room.title}
          me={{ id: person.id, name: room.names.get(person.id) ?? person.firstName, role: person.role }}
          mentorId={room.mentorId}
          names={room.names}
          makeBus={httpBus(room.id, room.mentorId)}
          iceServers={iceServers()}
          link={`${window.location.origin}/try/live/${room.id}`}
          backTo={back}
          heartbeat={isStudent ? () => demoRoomHeartbeat(room.id) : undefined}
          endClass={isStudent ? undefined : () => endDemoRoom(room.id)}
          isEnded={() => demoRoomEnded(room.id)}
        />
      )}
    </Page>
  )
}
