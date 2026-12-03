import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Notice, Page } from '../components/Layout'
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
        Demo · {active === 'student' ? 'You are Ravi, Class 7' : 'You are Meera, a mentor'}
      </p>
      <div className="flex flex-wrap items-center gap-4">
        {page === 'home' ? (
          <Link to={`/demo/${active}/classes`} className="btn btn-small">Classes &amp; Live Classes</Link>
        ) : (
          <Link to={`/demo/${active}`} className="text-sm font-extrabold underline">{active === 'student' ? '← Quizzes' : '← Students & sessions'}</Link>
        )}
        <Link to={page === 'home' ? `/demo/${other}` : `/demo/${other}/classes`} className="text-sm font-extrabold underline">
          {active === 'student' ? 'Switch to mentor view →' : 'Switch to student view →'}
        </Link>
      </div>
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
      <section className="box mt-6 p-6">
        <p className="label">New · Classes</p>
        <h2 className="mt-2 text-2xl font-extrabold">Classes &amp; Live Classes</h2>
        <p className="mt-2 max-w-3xl font-medium">
          Mentors make a class. Students find a mentor or ask for help. Then they meet in a live class inside TutorBridge.
          Open the mentor and the student in two tabs to see the live class connect.
        </p>
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <Link to="/demo/mentor/classes" className="btn btn-primary">Classes as Meera (mentor)</Link>
          <Link to="/demo/student/classes" className="btn">Classes as Ravi (student)</Link>
        </div>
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
