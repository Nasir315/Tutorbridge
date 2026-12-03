import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Notice } from '../../components/Layout'
import { SUBJECTS, classTitle, timeAgo, type MentorClass, type MentorClassesData, type Subject } from './types'

type Tab = 'classes' | 'requests'

export function MentorClasses({ data, liveLink }: { data: MentorClassesData; liveLink: (roomId: string) => string }) {
  const [tab, setTab] = useState<Tab>('classes')
  const waiting = data.requests.filter((request) => !request.invited).length
  return (
    <div className="has-bottom-actions">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label mb-1">Mentor · Classes</p>
          <h1 className="text-3xl font-extrabold lg:text-4xl">Your classes</h1>
          <p className="mt-2 flex flex-wrap items-center gap-2 font-semibold">
            {data.mentorName}{data.college ? ` · ${data.college}` : ''}
            {data.badge ? <span className="chip">{data.badge}</span> : data.verified ? <span className="chip">✓ Verified college email</span> : <span className="chip bg-white">Not verified yet</span>}
          </p>
        </div>
        <div className="grid w-full grid-cols-2 gap-3 sm:w-auto" role="tablist" aria-label="Classes sections">
          <button type="button" role="tab" aria-selected={tab === 'classes'} className={`btn btn-small ${tab === 'classes' ? 'btn-dark' : ''}`} onClick={() => setTab('classes')}>My classes</button>
          <button type="button" role="tab" aria-selected={tab === 'requests'} className={`btn btn-small ${tab === 'requests' ? 'btn-dark' : ''}`} onClick={() => setTab('requests')}>
            Help requests{waiting ? ` (${waiting})` : ''}
          </button>
        </div>
      </div>
      {tab === 'classes' ? <ClassList data={data} liveLink={liveLink} /> : <Requests data={data} />}
    </div>
  )
}

function ClassList({ data, liveLink }: { data: MentorClassesData; liveLink: (roomId: string) => string }) {
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[1.7fr_1fr]">
      <div className="flex flex-col gap-5">
        {data.classes.length === 0 && <p className="box p-5 font-semibold">No classes yet. Make your first class with the form.</p>}
        {data.classes.map((item) => <ClassCard key={item.id} item={item} data={data} liveLink={liveLink} />)}
      </div>
      <NewClassForm data={data} />
    </div>
  )
}

function ClassCard({ item, data, liveLink }: { item: MentorClass; data: MentorClassesData; liveLink: (roomId: string) => string }) {
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function start() {
    setBusy(true)
    setError('')
    try {
      const roomId = await data.startLive(item.id)
      navigate(liveLink(roomId))
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not start the live class.')
      setBusy(false)
    }
  }
  async function answer(studentId: string, approve: boolean) {
    setError('')
    try {
      await data.answerJoin(item.id, studentId, approve)
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not answer.')
    }
  }
  return (
    <section className="box p-5 lg:p-6" aria-label={classTitle(item)}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold">{classTitle(item)}</h2>
          <p className="font-semibold">{item.weeklySlot} · {item.members.length} of {item.maxStudents} seats taken</p>
        </div>
        {item.liveRoomId && (
          <span className="label inline-flex items-center gap-2 rounded-md border-2 border-ink bg-ember-soft px-2 py-1">
            <span className="h-2.5 w-2.5 rounded-full bg-ember" aria-hidden /> Live now
          </span>
        )}
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-[auto_1fr] sm:items-center">
        <div>
          <p className="label">Join code</p>
          <p className="mt-1 inline-block rounded-md border-[3px] border-ink bg-sun px-3 py-1 font-mono text-2xl font-extrabold tracking-[0.2em]" data-testid="join-code">{item.code}</p>
        </div>
        <p className="text-sm font-semibold text-muted">Give this code to the school teacher. Students type it to join this class straight away.</p>
      </div>

      <p className="label mt-4 mb-1">Students</p>
      <div className="flex flex-wrap gap-1.5">
        {item.members.map((member) => <span key={member.id} className="chip">{member.name}</span>)}
        {item.members.length === 0 && <span className="text-sm font-semibold text-muted">No students yet.</span>}
        {item.invitedCount > 0 && <span className="chip bg-white">{item.invitedCount} invite{item.invitedCount === 1 ? '' : 's'} waiting</span>}
      </div>

      {item.pending.length > 0 && (
        <div className="mt-4 flex flex-col gap-2">
          <p className="label">Asking to join</p>
          {item.pending.map((person) => (
            <div key={person.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border-2 border-ink bg-sun-soft p-3">
              <p className="font-bold">{person.name}, Class {person.classLevel}</p>
              <div className="flex gap-2">
                <button type="button" className="btn btn-small btn-primary" onClick={() => answer(person.id, true)}>Say yes</button>
                <button type="button" className="btn btn-small" onClick={() => answer(person.id, false)}>No</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {error && <div className="mt-3"><Notice tone="error">{error}</Notice></div>}
      <div className="class-actions mt-5">
        {item.liveRoomId ? (
          <Link to={liveLink(item.liveRoomId)} className="btn btn-primary w-full">Go to live class</Link>
        ) : (
          <button type="button" className="btn btn-primary w-full" onClick={start} disabled={busy}>{busy ? 'Starting…' : 'Start live class'}</button>
        )}
        <p className="mt-2 text-sm text-muted">Students in this class get a “Join live class” button and the link.</p>
      </div>
    </section>
  )
}

function NewClassForm({ data }: { data: MentorClassesData }) {
  const [subject, setSubject] = useState<Subject>('Science')
  const [classLevel, setClassLevel] = useState(7)
  const [weeklySlot, setWeeklySlot] = useState('Saturdays, 10:00 AM')
  const [maxStudents, setMaxStudents] = useState(8)
  const [error, setError] = useState('')
  const [made, setMade] = useState(false)
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    setMade(false)
    if (weeklySlot.trim().length < 3) return setError('Write the day and time, e.g. Saturdays, 10:00 AM.')
    setBusy(true)
    try {
      await data.createClass({ subject, classLevel, weeklySlot: weeklySlot.trim(), maxStudents })
      setMade(true)
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not make the class.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="box h-fit p-5 lg:p-6">
      <h2 className="text-2xl font-extrabold">Make a class</h2>
      <p className="mt-1 text-sm font-semibold text-muted">A class is a small group you teach every week.</p>
      <form className="mt-4 flex flex-col gap-3" onSubmit={submit}>
        <label className="label" htmlFor="c-subject">Subject</label>
        <select id="c-subject" className="field" value={subject} onChange={(event) => setSubject(event.target.value as Subject)}>
          {SUBJECTS.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label mb-1 block" htmlFor="c-level">Class</label>
            <select id="c-level" className="field" value={classLevel} onChange={(event) => setClassLevel(Number(event.target.value))}>
              {[6, 7, 8, 9, 10].map((level) => <option key={level} value={level}>Class {level}</option>)}
            </select>
          </div>
          <div>
            <label className="label mb-1 block" htmlFor="c-seats">Seats</label>
            <select id="c-seats" className="field" value={maxStudents} onChange={(event) => setMaxStudents(Number(event.target.value))}>
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((count) => <option key={count} value={count}>{count}</option>)}
            </select>
          </div>
        </div>
        <label className="label" htmlFor="c-slot">Day and time every week</label>
        <input id="c-slot" className="field" value={weeklySlot} maxLength={40} onChange={(event) => setWeeklySlot(event.target.value)} />
        {error && <Notice tone="error">{error}</Notice>}
        {made && <Notice>Class made. Its join code is on the class card.</Notice>}
        <button type="submit" className="btn btn-primary mt-1" disabled={busy}>{busy ? 'Making…' : 'Make class'}</button>
      </form>
    </section>
  )
}

function Requests({ data }: { data: MentorClassesData }) {
  if (!data.verified) {
    return (
      <section className="box max-w-2xl p-5 lg:p-6">
        <h2 className="text-2xl font-extrabold">Help requests</h2>
        <p className="mt-2 font-medium">Only mentors with a verified college email can see students asking for help. This keeps children safe.</p>
        <p className="mt-2 font-medium">You can still make classes and give the join code to a school teacher.</p>
      </section>
    )
  }
  return (
    <section className="box p-5 lg:p-6">
      <h2 className="text-2xl font-extrabold">Students asking for help</h2>
      <p className="mt-1 font-semibold text-muted">You only see the subject and class. No names. Invite a student to a class with the same subject and class.</p>
      {data.requests.length === 0 && <p className="mt-4 font-semibold">No requests right now.</p>}
      <ul className="mt-4 grid gap-3 lg:grid-cols-2">
        {data.requests.map((request) => <RequestCard key={request.id} data={data} request={request} />)}
      </ul>
    </section>
  )
}

function RequestCard({ data, request }: { data: MentorClassesData; request: MentorClassesData['requests'][number] }) {
  const matches = data.classes.filter((item) => item.subject === request.subject && item.classLevel === request.classLevel)
  const [classId, setClassId] = useState(matches[0]?.id ?? '')
  const [error, setError] = useState('')
  async function invite() {
    setError('')
    try {
      await data.invite(classId, request.id)
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not send the invite.')
    }
  }
  return (
    <li className="rounded-lg border-[3px] border-ink p-4">
      <div className="flex items-start justify-between gap-2">
        <p className="text-lg font-extrabold">A Class {request.classLevel} student needs help with {request.subject}</p>
      </div>
      <p className="text-sm text-muted">Posted {timeAgo(request.createdAt)}</p>
      {request.invited ? (
        <p className="mt-3 font-bold"><span className="chip">✓ Invited</span> Waiting for the student to say yes.</p>
      ) : matches.length ? (
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          {matches.length > 1 && (
            <select className="field" value={classId} onChange={(event) => setClassId(event.target.value)} aria-label="Which class">
              {matches.map((item) => <option key={item.id} value={item.id}>{item.weeklySlot}</option>)}
            </select>
          )}
          <button type="button" className="btn btn-small btn-primary w-full sm:w-auto" onClick={invite}>Invite to my {request.subject} class</button>
        </div>
      ) : (
        <p className="mt-3 text-sm font-semibold">Make a {request.subject} · Class {request.classLevel} class first, then invite.</p>
      )}
      {error && <div className="mt-2"><Notice tone="error">{error}</Notice></div>}
    </li>
  )
}
