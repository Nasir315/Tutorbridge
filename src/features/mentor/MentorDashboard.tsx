import { useState, type FormEvent } from 'react'
import { Notice } from '../../components/Layout'
import { downloadCertificate } from '../../lib/certificate'
import { PIN_RULE, USERNAME_RULE, formatHours, makePin, totalMinutes, verifiedMinutes, weakWords, type MentorData, type StudentSummary } from './types'

type Tab = 'students' | 'sessions'

function today(): string {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}

function shortDate(iso: string): string {
  return new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}

export function MentorDashboard({ data }: { data: MentorData }) {
  const [tab, setTab] = useState<Tab>('students')
  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label mb-1">Mentor</p>
          <h1 className="text-3xl font-extrabold lg:text-4xl">Hello, {data.mentorName}</h1>
        </div>
        <div className="grid w-full grid-cols-2 gap-3 sm:w-auto" role="tablist" aria-label="Mentor sections">
          {(['students', 'sessions'] as const).map((name) => (
            <button
              key={name}
              type="button"
              role="tab"
              aria-selected={tab === name}
              className={`btn btn-small ${tab === name ? 'btn-dark' : ''}`}
              onClick={() => setTab(name)}
            >
              {name === 'students' ? 'My students' : 'Sessions & hours'}
            </button>
          ))}
        </div>
      </div>
      {tab === 'students' ? <Students data={data} /> : <Sessions data={data} />}
    </div>
  )
}

function lastScore(student: StudentSummary): string {
  const last = student.attempts[0]
  return last ? `${last.score} of ${last.total}` : '—'
}

function Students({ data }: { data: MentorData }) {
  const [openId, setOpenId] = useState<string | null>(null)
  const open = data.students.find((student) => student.id === openId) ?? null
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[1.7fr_1fr]">
      <section className="box p-5 lg:p-6">
        <div className="mb-4 flex items-baseline justify-between">
          <h2 className="text-2xl font-extrabold">Scores and missed words</h2>
          <p className="label hidden sm:block">{data.students.length} {data.students.length === 1 ? 'student' : 'students'}</p>
        </div>
        {data.students.length === 0 && <p className="font-semibold">No students yet. Add one with the form.</p>}

        <table className="hidden w-full border-collapse text-left lg:table">
          <thead>
            <tr className="border-b-[3px] border-ink">
              <th className="label py-2 pr-3 whitespace-nowrap">Student</th>
              <th className="label py-2 pr-3 whitespace-nowrap">Quizzes</th>
              <th className="label py-2 pr-3 whitespace-nowrap">Last score</th>
              <th className="label py-2 whitespace-nowrap">Words to practise</th>
            </tr>
          </thead>
          <tbody>
            {data.students.map((student) => (
              <tr key={student.id} className={`border-b-2 border-ink/20 align-top ${openId === student.id ? 'bg-sun-soft' : ''}`}>
                <td className="py-3 pr-3">
                  <button type="button" className="text-left font-extrabold underline" onClick={() => setOpenId(openId === student.id ? null : student.id)}>
                    {student.displayName}
                  </button>
                  <p className="text-sm whitespace-nowrap text-muted">@{student.username} · Class {student.classLevel}</p>
                </td>
                <td className="py-3 pr-3 font-bold">{student.attempts.length}</td>
                <td className="py-3 pr-3 font-bold">{lastScore(student)}</td>
                <td className="py-3">
                  <div className="flex flex-wrap gap-1.5">
                    {weakWords(student.attempts).map((word) => <span key={word} className="chip">{word}</span>)}
                    {weakWords(student.attempts).length === 0 && <span className="text-sm text-muted">None yet</span>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <ul className="flex flex-col gap-3 lg:hidden">
          {data.students.map((student) => (
            <li key={student.id} className="rounded-lg border-[3px] border-ink p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-lg font-extrabold">{student.displayName}</p>
                  <p className="text-sm text-muted">@{student.username} · Class {student.classLevel}</p>
                </div>
                <div className="text-right">
                  <p className="label">Last score</p>
                  <p className="text-xl font-extrabold">{lastScore(student)}</p>
                </div>
              </div>
              <p className="label mt-3 mb-1">Words to practise</p>
              <div className="flex flex-wrap gap-1.5">
                {weakWords(student.attempts).map((word) => <span key={word} className="chip">{word}</span>)}
                {weakWords(student.attempts).length === 0 && <span className="text-sm text-muted">None yet</span>}
              </div>
              <button type="button" className="btn btn-small mt-3 w-full" onClick={() => setOpenId(openId === student.id ? null : student.id)}>
                {openId === student.id ? 'Hide quizzes' : `See ${student.attempts.length} ${student.attempts.length === 1 ? 'quiz' : 'quizzes'}`}
              </button>
              {openId === student.id && <AttemptList student={student} />}
            </li>
          ))}
        </ul>
        {open && (
          <div className="mt-5 hidden lg:block">
            <h3 className="text-xl font-extrabold">{open.displayName}&apos;s quizzes</h3>
            <AttemptList student={open} />
          </div>
        )}
      </section>
      <AddStudent data={data} />
    </div>
  )
}

function AttemptList({ student }: { student: StudentSummary }) {
  if (!student.attempts.length) return <p className="mt-3 font-semibold">No quizzes yet.</p>
  return (
    <ul className="mt-3 flex flex-col gap-2">
      {student.attempts.map((attempt) => (
        <li key={attempt.id} className="rounded-md border-2 border-ink p-3">
          <div className="flex justify-between gap-2 font-bold">
            <span>{attempt.title}</span>
            <span>{attempt.score} of {attempt.total}</span>
          </div>
          <p className="text-sm text-muted">
            {shortDate(attempt.createdAt)} · {attempt.missedWords.length ? `Missed: ${attempt.missedWords.join(', ')}` : 'No words missed'}
          </p>
        </li>
      ))}
    </ul>
  )
}

function AddStudent({ data }: { data: MentorData }) {
  const [displayName, setDisplayName] = useState('')
  const [username, setUsername] = useState('')
  const [classLevel, setClassLevel] = useState(7)
  const [pin, setPin] = useState(makePin)
  const [error, setError] = useState('')
  const [made, setMade] = useState<{ username: string; pin: string } | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    const cleanName = username.trim().toLowerCase()
    if (!displayName.trim()) return setError('Write the student’s first name.')
    if (!USERNAME_RULE.test(cleanName)) return setError('Username: 3 to 16 small letters or numbers, starting with a letter.')
    if (!PIN_RULE.test(pin)) return setError('The PIN must be 6 numbers.')
    setBusy(true)
    try {
      await data.createStudent({ displayName: displayName.trim(), username: cleanName, classLevel, pin })
      setMade({ username: cleanName, pin })
      setDisplayName('')
      setUsername('')
      setPin(makePin())
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not add the student.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="box h-fit p-5 lg:p-6">
      <h2 className="text-2xl font-extrabold">Add a student</h2>
      <p className="mt-1 text-sm font-semibold text-muted">No email or phone number is needed. Give the student their username and PIN on paper.</p>
      <form className="mt-4 flex flex-col gap-3" onSubmit={submit}>
        <label className="label" htmlFor="s-name">First name</label>
        <input id="s-name" className="field" value={displayName} onChange={(event) => setDisplayName(event.target.value)} maxLength={40} />
        <label className="label" htmlFor="s-user">Username</label>
        <input id="s-user" className="field" value={username} onChange={(event) => setUsername(event.target.value)} autoCapitalize="off" maxLength={16} placeholder="e.g. nasir7" />
        <label className="label" htmlFor="s-class">Class</label>
        <select id="s-class" className="field" value={classLevel} onChange={(event) => setClassLevel(Number(event.target.value))}>
          {[6, 7, 8, 9, 10].map((level) => <option key={level} value={level}>Class {level}</option>)}
        </select>
        <label className="label" htmlFor="s-pin">6-digit PIN</label>
        <div className="flex gap-2">
          <input id="s-pin" className="field font-mono tracking-widest" inputMode="numeric" value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 6))} />
          <button type="button" className="btn btn-small shrink-0" onClick={() => setPin(makePin())}>New PIN</button>
        </div>
        {error && <Notice tone="error">{error}</Notice>}
        {made && (
          <Notice>
            Added <strong>@{made.username}</strong>. PIN: <strong className="font-mono tracking-widest">{made.pin}</strong>. Write it down now. It is not shown again.
          </Notice>
        )}
        <button type="submit" className="btn btn-primary mt-1" disabled={busy}>{busy ? 'Adding…' : 'Add student'}</button>
      </form>
    </section>
  )
}

function Sessions({ data }: { data: MentorData }) {
  const [date, setDate] = useState(today)
  const [minutes, setMinutes] = useState(45)
  const [topic, setTopic] = useState('')
  const [studentId, setStudentId] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const total = totalMinutes(data.sessions)
  const nameOf = (id: string | null) => data.students.find((student) => student.id === id)?.displayName

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    if (!topic.trim()) return setError('Write what you worked on.')
    if (!(minutes >= 5 && minutes <= 480)) return setError('Minutes must be between 5 and 480.')
    if (date > today()) return setError('The date cannot be in the future.')
    setBusy(true)
    try {
      await data.addSession({ date, minutes, topic: topic.trim(), studentId: studentId || null })
      setTopic('')
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not save the session.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[1fr_1.5fr]">
      <div className="flex flex-col gap-6">
        <section className="box p-5 lg:p-6">
          <p className="label">Total mentoring time</p>
          <p className="mt-1 text-5xl font-extrabold">{formatHours(total)}</p>
          <p className="mt-1 font-semibold">{data.sessions.length} {data.sessions.length === 1 ? 'session' : 'sessions'} logged</p>
          {verifiedMinutes(data.sessions) > 0 && (
            <p className="mt-1 text-sm font-bold"><span className="chip">Verified live classes</span> {formatHours(verifiedMinutes(data.sessions))}</p>
          )}
          <button
            type="button"
            className="btn btn-primary mt-4 w-full"
            disabled={!data.sessions.length}
            onClick={() => void downloadCertificate({
              mentorName: data.mentorName,
              college: data.college,
              sessions: data.sessions,
              studentCount: data.students.length,
              demo: data.demo,
              origin: window.location.origin,
            })}
          >
            Download certificate (PDF)
          </button>
          <p className="mt-2 text-sm text-muted">The certificate lists total hours, verified live-class hours, and hours you logged yourself.</p>
        </section>
        <section className="box p-5 lg:p-6">
          <h2 className="text-2xl font-extrabold">Log a session</h2>
          <form className="mt-4 flex flex-col gap-3" onSubmit={submit}>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label mb-1 block" htmlFor="m-date">Date</label>
                <input id="m-date" type="date" className="field" value={date} max={today()} onChange={(event) => setDate(event.target.value)} />
              </div>
              <div>
                <label className="label mb-1 block" htmlFor="m-min">Minutes</label>
                <input id="m-min" type="number" min={5} max={480} step={5} className="field" value={minutes} onChange={(event) => setMinutes(Number(event.target.value))} />
              </div>
            </div>
            <label className="label" htmlFor="m-topic">What did you work on?</label>
            <input id="m-topic" className="field" value={topic} maxLength={80} onChange={(event) => setTopic(event.target.value)} placeholder="e.g. Photosynthesis words" />
            <label className="label" htmlFor="m-student">Student (optional)</label>
            <select id="m-student" className="field" value={studentId} onChange={(event) => setStudentId(event.target.value)}>
              <option value="">Group or not set</option>
              {data.students.map((student) => <option key={student.id} value={student.id}>{student.displayName}</option>)}
            </select>
            {error && <Notice tone="error">{error}</Notice>}
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save session'}</button>
          </form>
        </section>
      </div>
      <section className="box h-fit p-5 lg:p-6">
        <h2 className="mb-4 text-2xl font-extrabold">Logged sessions</h2>
        {data.sessions.length === 0 && <p className="font-semibold">No sessions yet.</p>}
        <ul className="flex flex-col gap-2">
          {data.sessions.map((session) => (
            <li key={session.id} className="flex items-center justify-between gap-3 rounded-md border-2 border-ink p-3">
              <div>
                <p className="font-extrabold">{session.topic}</p>
                {session.source === 'live' && <span className="chip mt-1">Verified live class</span>}
                <p className="text-sm text-muted">
                  {shortDate(session.date)} · {formatHours(session.minutes)}{nameOf(session.studentId) ? ` · ${nameOf(session.studentId)}` : ''}
                  {session.attendees?.length && !nameOf(session.studentId) ? ` · ${session.attendees.join(', ')}` : ''}
                </p>
              </div>
              <button type="button" className="btn btn-small shrink-0" onClick={() => { if (window.confirm('Delete this session?')) void data.removeSession(session.id) }} aria-label={`Delete session ${session.topic}`}>
                Delete
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
