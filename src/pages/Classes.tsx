import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { Notice, Page } from '../components/Layout'
import { DEMO_MENTOR_ID, useDemoMentorClasses, useDemoRoom, useDemoStudentClasses } from '../data/demoClasses'
import { DEMO_STUDENT_ID, recordDemoLiveSession } from '../data/demoStore'
import { MentorClasses } from '../features/classes/MentorClasses'
import { StudentClasses } from '../features/classes/StudentClasses'
import { broadcastBus } from '../features/live/bus'
import { LiveRoom, type EndSummary } from '../features/live/LiveRoom'
import type { Peer } from '../features/live/mesh'
import { roleOf, useSession } from '../lib/backend'
import { endLiveClass, iceServers, loadRoom, markAttendance, realtimeBus, roomEnded, useMentorClasses, useStudentClasses, type RealRoom } from '../lib/classesBackend'
import { DemoBar } from './Demo'

const demoLink = (as: 'mentor' | 'student') => (roomId: string) => `/demo/live/${roomId}?as=${as}`
const realLink = (roomId: string) => `/live/${roomId}`

/* ---------- Demo (no login, all in this browser) ---------- */

export function DemoMentorClasses() {
  const data = useDemoMentorClasses()
  return (
    <Page right={<Link to="/demo" className="btn btn-small">Exit demo</Link>}>
      <DemoBar active="mentor" page="classes" />
      <MentorClasses data={data} liveLink={demoLink('mentor')} />
      <div className="mt-8 flex justify-end">
        <button type="button" className="btn btn-small" onClick={data.reset}>Reset demo classes</button>
      </div>
    </Page>
  )
}

export function DemoStudentClasses() {
  const data = useDemoStudentClasses()
  return (
    <Page right={<Link to="/demo" className="btn btn-small">Exit demo</Link>}>
      <DemoBar active="student" page="classes" />
      <StudentClasses data={data} liveLink={demoLink('student')} />
    </Page>
  )
}

interface Attendance { first: number; last: number; here: boolean }

export function DemoLive() {
  const { roomId = '' } = useParams()
  const [params] = useSearchParams()
  const as = params.get('as') === 'mentor' ? 'mentor' : 'student'
  const demo = useDemoRoom(roomId)
  const meId = as === 'mentor' ? DEMO_MENTOR_ID : DEMO_STUDENT_ID
  const attendance = useRef(new Map<string, Attendance>())
  const back = `/demo/${as}/classes`

  const onPeers = useCallback((peers: Peer[]) => {
    const now = Date.now()
    // Like the real check-ins: a student counts from the moment they join the room.
    const here = new Set(peers.filter((peer) => peer.id !== DEMO_MENTOR_ID).map((peer) => peer.id))
    for (const [id, item] of attendance.current) {
      if (item.here) item.last = now
      item.here = here.has(id)
    }
    for (const id of here) if (!attendance.current.has(id)) attendance.current.set(id, { first: now, last: now, here: true })
  }, [])

  const endClass = useCallback(async (): Promise<EndSummary> => {
    const now = Date.now()
    demo.endRoom()
    const people = [...attendance.current.entries()].map(([id, item]) => ({ id, first: item.first, last: item.here ? now : item.last }))
    if (!people.length) return { saved: false, minutes: 0, attendees: 0, note: 'Nobody joined, so no hours were saved. A live class only counts when students come.' }
    const start = Math.min(...people.map((p) => p.first))
    const end = Math.max(...people.map((p) => p.last))
    const minutes = Math.max(1, Math.ceil((end - start) / 60000))
    const names = people.map((p) => demo.names?.get(p.id) ?? 'Student')
    recordDemoLiveSession({ minutes, topic: `Live class: ${demo.title}`, studentId: people.length === 1 ? people[0].id : null, attendees: names })
    return { saved: true, minutes, attendees: people.length, note: 'It is in Sessions & hours and on the certificate. (Real classes must be 5 minutes or more to count.)' }
  }, [demo])

  // Decide once, when the page opens. After that the live class stays on screen, even when it ends.
  const [entry] = useState(() => (!demo.room ? 'none' : demo.room.endedAt ? 'ended' : !demo.isMember(meId) ? 'not-member' : 'ok'))

  let body: ReactNode
  if (entry === 'none') {
    body = <Gate title="This live class is not running" text="In the demo, start a live class from the mentor’s Classes page, then open the student link in another tab." back={back} />
  } else if (entry === 'ended') {
    body = <Gate title="This live class has ended" text="Start a new one from the mentor’s Classes page." back={back} />
  } else if (entry === 'not-member') {
    body = <Gate title="Only students in this class can join" text="Nasir is not in this class, so he cannot join its live class." back={back} />
  } else {
    body = (
      <LiveRoom
        demo
        roomId={roomId}
        title={demo.title}
        me={{ id: meId, name: as === 'mentor' ? 'Aien' : 'Nasir', role: as }}
        mentorId={demo.mentorId}
        names={demo.names ?? undefined}
        makeBus={broadcastBus(roomId)}
        iceServers={[]}
        link={`${window.location.origin}/demo/live/${roomId}?as=student`}
        backTo={back}
        onPeers={as === 'mentor' ? onPeers : undefined}
        endClass={as === 'mentor' ? endClass : undefined}
      />
    )
  }
  return (
    <Page right={<Link to="/demo" className="btn btn-small">Exit demo</Link>}>
      <p className="label mb-5 inline-flex w-fit items-center gap-2 rounded-md border-2 border-ink bg-sun px-2 py-1">
        Demo · {as === 'mentor' ? 'You are Aien, a mentor' : 'You are Nasir, Class 7'} · This tab only talks to other tabs in this browser
      </p>
      {body}
    </Page>
  )
}

export function Gate({ title, text, back }: { title: string; text: string; back: string }) {
  return (
    <section className="box max-w-xl p-5 lg:p-7">
      <h1 className="text-3xl font-extrabold">{title}</h1>
      <p className="mt-2 text-lg font-medium">{text}</p>
      <Link to={back} className="btn btn-primary mt-5 w-full">Back to Classes</Link>
    </section>
  )
}

/* ---------- Real accounts ---------- */

function SignedIn({ children }: { children: (session: Session) => ReactNode }) {
  const { session, loading } = useSession()
  if (loading) return <Page><p className="font-semibold">Loading…</p></Page>
  if (!session) return <Navigate to="/login" replace />
  return <>{children(session)}</>
}

export function ClassesHome() {
  return <SignedIn>{(session) => (roleOf(session) === 'student' ? <StudentClassesScreen session={session} /> : <MentorClassesScreen session={session} />)}</SignedIn>
}

function StudentClassesScreen({ session }: { session: Session }) {
  const data = useStudentClasses(session)
  return (
    <Page right={<Link to="/student" className="btn btn-small">← Quizzes</Link>}>
      {data.loading ? <p className="font-semibold">Loading…</p> : <StudentClasses data={data} liveLink={realLink} />}
    </Page>
  )
}

function MentorClassesScreen({ session }: { session: Session }) {
  const data = useMentorClasses(session)
  return (
    <Page right={<Link to="/mentor" className="btn btn-small">← Students</Link>}>
      {data.error && <div className="mb-4"><Notice tone="error">{data.error}</Notice></div>}
      {data.loading ? <p className="font-semibold">Loading…</p> : <MentorClasses data={data} liveLink={realLink} />}
    </Page>
  )
}

export function LivePage() {
  return <SignedIn>{(session) => <LiveScreen session={session} />}</SignedIn>
}

function LiveScreen({ session }: { session: Session }) {
  const { roomId = '' } = useParams()
  const [room, setRoom] = useState<RealRoom | null | 'loading'>('loading')
  const isStudent = roleOf(session) === 'student'
  useEffect(() => {
    let cancelled = false
    loadRoom(roomId).then((found) => { if (!cancelled) setRoom(found) }).catch(() => { if (!cancelled) setRoom(null) })
    return () => { cancelled = true }
  }, [roomId])
  const myName = room && room !== 'loading' ? room.names.get(session.user.id) ?? 'Me' : 'Me'
  return (
    <Page right={<Link to="/classes" className="btn btn-small">← Classes</Link>}>
      {room === 'loading' && <p className="font-semibold">Loading…</p>}
      {room === null && <Gate title="You cannot join this live class" text="This link is only for the mentor and students of this class, or the class has ended." back="/classes" />}
      {room && room !== 'loading' && (
        <LiveRoom
          roomId={room.id}
          title={room.title}
          me={{ id: session.user.id, name: myName, role: isStudent ? 'student' : 'mentor' }}
          mentorId={room.mentorId}
          names={room.names}
          makeBus={realtimeBus(room.id)}
          iceServers={iceServers()}
          link={`${window.location.origin}/live/${room.id}`}
          backTo="/classes"
          heartbeat={isStudent ? () => markAttendance(room.id) : undefined}
          endClass={isStudent ? undefined : () => endLiveClass(room.id)}
          isEnded={() => roomEnded(room.id)}
        />
      )}
    </Page>
  )
}
