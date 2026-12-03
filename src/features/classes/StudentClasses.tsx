import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Notice } from '../../components/Layout'
import { CODE_RULE, SUBJECTS, classTitle, type StudentClass, type StudentClassesData, type Subject } from './types'

export function StudentClasses({ data, liveLink }: { data: StudentClassesData; liveLink: (roomId: string) => string }) {
  const live = data.myClasses.filter((item) => item.liveRoomId)
  return (
    <div className="has-bottom-actions">
      <div className="mb-6">
        <p className="label mb-1">Classes</p>
        <h1 className="text-3xl font-extrabold lg:text-4xl">Your classes</h1>
        <p className="mt-2 font-semibold">{data.studentName ? `${data.studentName} · ` : ''}Class {data.classLevel}</p>
      </div>

      {live.map((item) => (
        <section key={item.id} className="box mb-6 bg-sun p-5 lg:p-6" aria-label="Live class now">
          <p className="label flex items-center gap-2"><span className="h-3 w-3 rounded-full border-2 border-ink bg-ember" aria-hidden /> Live now</p>
          <h2 className="mt-1 text-2xl font-extrabold">{classTitle(item)} with {item.mentorFirstName}</h2>
          <div className="class-actions">
            <Link to={liveLink(item.liveRoomId!)} className="btn btn-dark mt-4 w-full sm:w-auto sm:min-w-64">Join live class</Link>
          </div>
          <p className="mt-3 text-sm font-semibold break-all">Link: {window.location.origin}{liveLink(item.liveRoomId!)}</p>
        </section>
      ))}

      <div className="grid items-start gap-6 lg:grid-cols-[1.6fr_1fr]">
        <div className="flex flex-col gap-6">
          <section className="box p-5 lg:p-6">
            <h2 className="text-2xl font-extrabold">My classes</h2>
            {data.myClasses.length === 0 && <p className="mt-3 font-semibold">You are not in a class yet. Ask to join one below, or type a code from your teacher.</p>}
            <ul className="mt-3 flex flex-col gap-3">
              {data.myClasses.map((item) => <MyClass key={item.id} item={item} data={data} liveLink={liveLink} />)}
            </ul>
          </section>
          <FindMentor data={data} />
        </div>
        <div className="flex flex-col gap-6">
          <JoinWithCode data={data} />
          <AskForHelp data={data} />
        </div>
      </div>
    </div>
  )
}

function MentorLine({ item }: { item: StudentClass }) {
  return (
    <p className="text-sm font-semibold text-muted">
      {item.mentorFirstName}{item.college ? ` · ${item.college}` : ''} · {item.weeklySlot}
    </p>
  )
}

function MyClass({ item, data, liveLink }: { item: StudentClass; data: StudentClassesData; liveLink: (roomId: string) => string }) {
  const [error, setError] = useState('')
  async function answer(accept: boolean) {
    setError('')
    try {
      await data.answerInvite(item.id, accept)
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not answer.')
    }
  }
  return (
    <li className="rounded-lg border-[3px] border-ink p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-lg font-extrabold">{classTitle(item)}</p>
          <MentorLine item={item} />
        </div>
        {item.myStatus === 'approved' && <span className="chip">In this class</span>}
        {item.myStatus === 'pending' && <span className="chip bg-white">Waiting</span>}
        {item.myStatus === 'invited' && <span className="chip bg-ember-soft">Invite</span>}
      </div>
      {item.myStatus === 'pending' && <p className="mt-2 font-semibold">You asked to join. Waiting for {item.mentorFirstName} to say yes.</p>}
      {item.myStatus === 'invited' && (
        <div className="mt-3">
          <p className="font-semibold">{item.mentorFirstName} saw your help request and invited you.</p>
          <div className="mt-2 grid grid-cols-2 gap-3">
            <button type="button" className="btn btn-small btn-primary" onClick={() => answer(true)}>Yes, join</button>
            <button type="button" className="btn btn-small" onClick={() => answer(false)}>No, thanks</button>
          </div>
        </div>
      )}
      {item.myStatus === 'approved' && (
        item.liveRoomId
          ? <div className="class-actions"><Link to={liveLink(item.liveRoomId)} className="btn btn-primary btn-small mt-3 w-full">Join live class</Link></div>
          : <p className="mt-2 text-sm font-semibold">No live class right now. Your mentor starts it at class time.</p>
      )}
      {error && <div className="mt-2"><Notice tone="error">{error}</Notice></div>}
    </li>
  )
}

function FindMentor({ data }: { data: StudentClassesData }) {
  const [error, setError] = useState('')
  const sorted = [...data.openClasses].sort((a, b) => Number(b.classLevel === data.classLevel) - Number(a.classLevel === data.classLevel))
  async function ask(id: string) {
    setError('')
    try {
      await data.askToJoin(id)
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not ask to join.')
    }
  }
  return (
    <section className="box p-5 lg:p-6">
      <h2 className="text-2xl font-extrabold">Find a mentor</h2>
      <p className="mt-1 font-semibold text-muted">Open classes by college mentors with a verified college email.</p>
      {error && <div className="mt-3"><Notice tone="error">{error}</Notice></div>}
      {sorted.length === 0 && <p className="mt-3 font-semibold">No open classes right now. Ask for help instead, and a mentor can invite you.</p>}
      <ul className="mt-3 grid gap-3 sm:grid-cols-2">
        {sorted.map((item) => (
          <li key={item.id} className="flex flex-col rounded-lg border-[3px] border-ink p-4">
            <p className="text-lg font-extrabold">{classTitle(item)}</p>
            <MentorLine item={item} />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {item.badge ? <span className="chip">{item.badge}</span> : item.verified && <span className="chip">✓ Verified</span>}
              <span className="chip bg-white">{item.seatsLeft > 0 ? `${item.seatsLeft} seats left` : 'Full'}</span>
            </div>
            <button type="button" className="btn btn-small mt-3 w-full" disabled={item.seatsLeft <= 0} onClick={() => ask(item.id)}>Ask to join</button>
          </li>
        ))}
      </ul>
    </section>
  )
}

function JoinWithCode({ data }: { data: StudentClassesData }) {
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    setDone(false)
    const clean = code.trim().toUpperCase()
    if (!CODE_RULE.test(clean)) return setError('The code has 6 letters and numbers.')
    try {
      await data.joinWithCode(clean)
      setDone(true)
      setCode('')
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'That code did not work.')
    }
  }
  return (
    <section className="box p-5 lg:p-6">
      <h2 className="text-2xl font-extrabold">Have a class code?</h2>
      <p className="mt-1 text-sm font-semibold text-muted">Your teacher or mentor gives you this code.</p>
      <form className="mt-3 flex flex-col gap-3" onSubmit={submit}>
        <label className="label" htmlFor="j-code">Class code</label>
        <input id="j-code" className="field font-mono text-xl font-bold tracking-[0.2em] uppercase" value={code} maxLength={6} autoCapitalize="characters" autoComplete="off" onChange={(event) => setCode(event.target.value)} placeholder="K7M3QX" />
        {error && <Notice tone="error">{error}</Notice>}
        {done && <Notice>You joined the class.</Notice>}
        <button type="submit" className="btn btn-primary">Join class</button>
      </form>
    </section>
  )
}

function AskForHelp({ data }: { data: StudentClassesData }) {
  const [subject, setSubject] = useState<Subject>('Maths')
  const [error, setError] = useState('')
  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    try {
      await data.postRequest(subject)
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not ask for help.')
    }
  }
  return (
    <section className="box p-5 lg:p-6">
      <h2 className="text-2xl font-extrabold">Need help with a subject?</h2>
      <p className="mt-1 text-sm font-semibold text-muted">Mentors only see the subject and your class. Not your name.</p>
      <form className="mt-3 flex flex-col gap-3" onSubmit={submit}>
        <label className="label" htmlFor="h-subject">Subject</label>
        <select id="h-subject" className="field" value={subject} onChange={(event) => setSubject(event.target.value as Subject)}>
          {SUBJECTS.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
        {error && <Notice tone="error">{error}</Notice>}
        <button type="submit" className="btn">Ask for help</button>
      </form>
      {data.myRequests.length > 0 && (
        <ul className="mt-4 flex flex-col gap-2">
          {data.myRequests.map((request) => (
            <li key={request.id} className="flex items-center justify-between gap-2 rounded-md border-2 border-ink p-3">
              <span className="font-bold">Asked for help: {request.subject}</span>
              <button type="button" className="btn btn-small shrink-0" onClick={() => data.closeRequest(request.id)} aria-label={`Remove ${request.subject} request`}>Remove</button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
