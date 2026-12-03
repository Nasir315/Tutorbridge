import { useEffect, useState, type ReactNode } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { Notice, Page } from '../components/Layout'
import { MentorDashboard } from '../features/mentor/MentorDashboard'
import type { Attempt } from '../features/mentor/types'
import { MakeQuiz } from '../features/quiz/MakeQuiz'
import { QuizRunner } from '../features/quiz/QuizRunner'
import { logOut, myAttempts, roleOf, saveAttempt, useMentorData, useSession, type Role } from '../lib/backend'
import { requireSupabase } from '../lib/supabase'
import type { Quiz } from '../quiz/makeQuiz'

function RequireRole({ role, children }: { role: Role; children: (session: Session) => ReactNode }) {
  const { session, loading } = useSession()
  if (loading) return <Page><p className="font-semibold">Loading…</p></Page>
  if (!session || roleOf(session) !== role) return <Navigate to="/login" replace />
  return <>{children(session)}</>
}

function LogOutButton() {
  const navigate = useNavigate()
  return <button type="button" className="btn btn-small" onClick={async () => { await logOut(); navigate('/') }}>Log out</button>
}

/** Phones have no room in the header, so the Classes link sits at the top of the page instead. */
function ClassesLinkForPhones() {
  return <Link to="/classes" className="btn btn-primary mb-5 w-full sm:hidden">Classes &amp; Live Classes</Link>
}

export function StudentHome() {
  return <RequireRole role="student">{(session) => <StudentScreen session={session} />}</RequireRole>
}

function StudentScreen({ session }: { session: Session }) {
  const [quiz, setQuiz] = useState<Quiz | null>(null)
  const [name, setName] = useState('')
  const [past, setPast] = useState<Attempt[]>([])
  const [saveError, setSaveError] = useState('')

  useEffect(() => {
    requireSupabase().from('students').select('display_name').eq('id', session.user.id).maybeSingle().then(({ data }) => setName(data?.display_name ?? ''))
    myAttempts().then(setPast)
  }, [session.user.id, quiz])

  return (
    <Page right={<><Link to="/classes" className="btn btn-small btn-primary hidden sm:inline-flex">Classes</Link><LogOutButton /></>}>
      <ClassesLinkForPhones />
      <p className="label mb-4">{name ? `Hi, ${name}` : 'Student'}</p>
      {quiz ? (
        <QuizRunner
          key={quiz.passage}
          quiz={quiz}
          onNewPage={() => setQuiz(null)}
          onFinish={(outcome) => saveAttempt(session.user.id, outcome).catch((problem: Error) => setSaveError(problem.message))}
          resultsNote={saveError ? <Notice tone="error">{saveError}</Notice> : <Notice>Saved. Your mentor can see this score.</Notice>}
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

export function MentorHome() {
  return <RequireRole role="mentor">{(session) => <MentorScreen session={session} />}</RequireRole>
}

function MentorScreen({ session }: { session: Session }) {
  const data = useMentorData(session)
  return (
    <Page right={<><Link to="/classes" className="btn btn-small btn-primary hidden sm:inline-flex">Classes</Link><LogOutButton /></>}>
      <ClassesLinkForPhones />
      {data.error && <div className="mb-4"><Notice tone="error">{data.error}</Notice></div>}
      {data.loading ? <p className="font-semibold">Loading…</p> : <MentorDashboard data={data} />}
    </Page>
  )
}

export function Privacy() {
  return (
    <Page wide={false} right={<Link to="/demo" className="btn btn-small">Try the demo</Link>}>
      <h1 className="text-4xl font-extrabold">Privacy</h1>
      <div className="box mt-6 flex flex-col gap-4 p-5 text-lg font-medium lg:p-7">
        <p><strong>Photos stay on the phone.</strong> The words are read inside the browser. The photo is never uploaded or saved.</p>
        <p><strong>Students:</strong> we keep a first name, a username, the class, quiz scores and the words they missed. No email or phone number.</p>
        <p><strong>Mentors:</strong> we keep a name, an email and the sessions they log.</p>
        <p><strong>Classes:</strong> we keep each class, who is in it, and for live classes the date, minutes and who came. Help requests show mentors only the subject and class, never a name.</p>
        <p><strong>Live classes are not recorded.</strong> Video and voice go straight between the browsers in the class. They are not saved anywhere.</p>
        <p><strong>No ads. No tracking.</strong> We do not sell or share data.</p>
        <p><strong>Demo accounts:</strong> the quick-look demo keeps everything in your browser. Your own demo account keeps only a first name, the class, quiz scores, classes and live-class minutes on our demo server. It is deleted after 7 days, or right away with &ldquo;Delete my demo data now&rdquo;. For rate limits we keep a scrambled (hashed) form of the network address for one day, not the address itself.</p>
        <p>A mentor can ask for a student&apos;s data to be deleted at any time.</p>
        <p>TutorBridge is designed to align with India&apos;s DPDP Act.</p>
      </div>
    </Page>
  )
}

export function NotFound() {
  return (
    <Page wide={false}>
      <h1 className="text-4xl font-extrabold">Page not found</h1>
      <Link to="/" className="btn btn-primary mt-6">Go home</Link>
    </Page>
  )
}
