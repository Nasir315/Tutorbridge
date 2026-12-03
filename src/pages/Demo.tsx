import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Notice, Page } from '../components/Layout'
import { recordDemoAttempt, useDemoMentor } from '../data/demoStore'
import { MentorDashboard } from '../features/mentor/MentorDashboard'
import { MakeQuiz } from '../features/quiz/MakeQuiz'
import { QuizRunner } from '../features/quiz/QuizRunner'
import type { Quiz } from '../quiz/makeQuiz'

function DemoBar({ active }: { active: 'student' | 'mentor' }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <p className="label inline-flex w-fit items-center gap-2 rounded-md border-2 border-ink bg-sun px-2 py-1">
        Demo · {active === 'student' ? 'You are Ravi, Class 7' : 'You are Meera, a mentor'}
      </p>
      <Link to={active === 'student' ? '/demo/mentor' : '/demo/student'} className="text-sm font-extrabold underline">
        {active === 'student' ? 'Switch to mentor view →' : 'Switch to student view →'}
      </Link>
    </div>
  )
}

export function DemoHome() {
  return (
    <Page right={<Link to="/login" className="btn btn-small">Log in</Link>}>
      <p className="label mb-2">Demo · no login</p>
      <h1 className="text-4xl font-extrabold lg:text-5xl">Try TutorBridge</h1>
      <p className="mt-3 max-w-2xl text-lg font-medium">Everything in the demo stays in this browser. Nothing is sent to a server.</p>
      <div className="mt-8 grid gap-6 md:grid-cols-2">
        <Link to="/demo/student" className="box block p-6 no-underline transition-transform hover:-translate-y-0.5">
          <p className="label">Student</p>
          <h2 className="mt-2 text-2xl font-extrabold">Make a quiz from a page</h2>
          <p className="mt-2 font-medium">Upload a photo of a textbook page, or use a sample page. Then fill in the blanks.</p>
          <span className="btn btn-primary mt-5 w-full">Start as a student</span>
        </Link>
        <Link to="/demo/mentor" className="box block p-6 no-underline transition-transform hover:-translate-y-0.5">
          <p className="label">Mentor</p>
          <h2 className="mt-2 text-2xl font-extrabold">See how students are doing</h2>
          <p className="mt-2 font-medium">Check scores and missed words. Log your sessions and download a certificate of hours.</p>
          <span className="btn mt-5 w-full">Start as a mentor</span>
        </Link>
      </div>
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
