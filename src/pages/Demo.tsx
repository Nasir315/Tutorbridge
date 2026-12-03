import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Notice, Page } from '../components/Layout'
import { useDemoAccount } from '../data/demoAccounts'
import { recordDemoAttempt, useDemoMentor } from '../data/demoStore'
import { MentorDashboard } from '../features/mentor/MentorDashboard'
import { MakeQuiz } from '../features/quiz/MakeQuiz'
import { QuizRunner } from '../features/quiz/QuizRunner'
import type { Quiz } from '../quiz/makeQuiz'

export function DemoBar({ active, page = 'home' }: { active: 'student' | 'mentor'; page?: 'home' | 'classes' }) {
  const other = active === 'student' ? 'mentor' : 'student'
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <p className="label inline-flex w-fit items-center gap-2 rounded-md border-2 border-ink bg-sun px-2 py-1">
        Demo · {active === 'student' ? 'You are Nasir, Class 7' : 'You are Aien, a mentor'}
      </p>
      <div className="flex flex-wrap items-center gap-4">
        {page === 'home' ? (
          <Link to={`/demo/${active}/classes`} className="btn btn-small">Classes &amp; Live Classes</Link>
        ) : (
          <Link to={`/demo/${active}`} className="inline-flex min-h-11 items-center text-sm font-extrabold underline">{active === 'student' ? '← Quizzes' : '← Students & sessions'}</Link>
        )}
        <Link to={page === 'home' ? `/demo/${other}` : `/demo/${other}/classes`} className="inline-flex min-h-11 items-center text-sm font-extrabold underline">
          {active === 'student' ? 'Switch to mentor view →' : 'Switch to student view →'}
        </Link>
      </div>
    </div>
  )
}

export function DemoHome() {
  const { person } = useDemoAccount()
  return (
    <Page right={<Link to="/login" className="btn btn-small">Log in</Link>}>
      <p className="label mb-2">Demo</p>
      <h1 className="text-4xl font-extrabold lg:text-5xl">Try TutorBridge</h1>
      <p className="mt-3 max-w-2xl text-lg font-medium">There are two ways to try it. Pick one.</p>

      <section className="mt-8" aria-labelledby="quick-look">
        <p className="label inline-flex rounded-md border-2 border-ink bg-white px-2 py-1">Way 1 · Quick look · sample data · no account</p>
        <h2 id="quick-look" className="mt-3 text-2xl font-extrabold">Look around as Nasir or Aien</h2>
        <p className="mt-1 max-w-3xl font-medium">Sample people with sample scores. Everything stays in this browser. Nothing is sent to a server.</p>
        <div className="mt-4 grid gap-6 md:grid-cols-2">
          <Link to="/demo/student" className="box block p-6 no-underline transition-transform hover:-translate-y-0.5">
            <p className="label">Student · Nasir, Class 7</p>
            <h3 className="mt-2 text-2xl font-extrabold">Make a quiz from a page</h3>
            <p className="mt-2 font-medium">Take a photo of a textbook page, or use a sample page. Then fill in the blanks.</p>
            <span className="btn btn-primary mt-5 w-full">Start as a student</span>
          </Link>
          <Link to="/demo/mentor" className="box block p-6 no-underline transition-transform hover:-translate-y-0.5">
            <p className="label">Mentor · Aien</p>
            <h3 className="mt-2 text-2xl font-extrabold">See how students are doing</h3>
            <p className="mt-2 font-medium">Check scores and missed words. Log your sessions and download a certificate of hours.</p>
            <span className="btn mt-5 w-full">Start as a mentor</span>
          </Link>
        </div>
        <div className="box mt-6 p-6">
          <h3 className="text-xl font-extrabold">Classes &amp; Live Classes</h3>
          <p className="mt-2 max-w-3xl font-medium">Open the mentor and the student in two tabs to see a live class connect.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Link to="/demo/mentor/classes" className="btn">Classes as Aien (mentor)</Link>
            <Link to="/demo/student/classes" className="btn">Classes as Nasir (student)</Link>
          </div>
        </div>
      </section>

      <section className="box mt-10 bg-sun-soft p-6" aria-labelledby="own-account">
        <p className="label inline-flex rounded-md border-2 border-ink bg-sun px-2 py-1">Way 2 · Your own demo account · saved online</p>
        <h2 id="own-account" className="mt-3 text-2xl font-extrabold">Make a student and a mentor with your own names</h2>
        <p className="mt-1 max-w-3xl font-medium">
          Only a first name and class. Scores, classes and live-class hours are saved online, so they work across phones and laptops.
          You get a username and a 6-digit PIN. Demo data, deleted after 7 days.
        </p>
        {person ? (
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Link to={person.role === 'student' ? '/try/student' : '/try/mentor'} className="btn btn-primary">Continue as {person.firstName}</Link>
            <span className="font-semibold">You are logged in as @{person.username} on this device.</span>
          </div>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <Link to="/try/student/new" className="btn btn-primary">Make a student account</Link>
            <Link to="/try/mentor/new" className="btn">Make a mentor account</Link>
            <Link to="/try/login" className="btn">Log in with username + PIN</Link>
          </div>
        )}
        <p className="mt-4 text-sm font-semibold text-muted">Tip: make the mentor on a laptop and the student on a phone. The mentor makes a class and shares its code.</p>
      </section>
    </Page>
  )
}

export function DemoStudent() {
  const [quiz, setQuiz] = useState<Quiz | null>(null)
  return (
    <Page right={<Link to="/demo" className="btn btn-small">Exit demo</Link>}>
      <DemoBar active="student" />
      {quiz ? (
        <QuizRunner
          key={quiz.passage}
          quiz={quiz}
          onFinish={recordDemoAttempt}
          onNewPage={() => setQuiz(null)}
          resultsNote={
            <Notice>
              Your mentor can now see this score. <Link className="underline" to="/demo/mentor">Open the mentor view</Link>.
            </Notice>
          }
        />
      ) : (
        <MakeQuiz onReady={setQuiz} />
      )}
    </Page>
  )
}

export function DemoMentor() {
  const data = useDemoMentor()
  return (
    <Page right={<Link to="/demo" className="btn btn-small">Exit demo</Link>}>
      <DemoBar active="mentor" />
      <MentorDashboard data={data} />
      <div className="mt-8 flex justify-end">
        <button type="button" className="btn btn-small" onClick={data.reset}>Reset demo data</button>
      </div>
    </Page>
  )
}
