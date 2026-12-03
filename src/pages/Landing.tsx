import { Link } from 'react-router-dom'
import { Page } from '../components/Layout'

const STEPS = [
  { title: 'Snap a page', text: 'The student takes a photo of an English textbook page. The photo stays on the phone.' },
  { title: 'Fill the blanks', text: 'TutorBridge hides key words. The student types them. Stuck? Four choices from the page appear.' },
  { title: 'Mentor helps', text: 'The college mentor sees scores and missed words, and plans the next session.' },
]

export function Landing() {
  return (
    <Page right={<Link to="/login" className="btn btn-small">Log in</Link>}>
      <section className="grid items-center gap-8 lg:grid-cols-[1.25fr_1fr] lg:gap-12">
        <div>
          <p className="label mb-3">For Classes 6 to 10</p>
          <h1 className="text-4xl leading-tight font-extrabold lg:text-6xl lg:leading-[1.05]">
            College mentors help school students learn from their own textbook.
          </h1>
          <p className="mt-5 max-w-xl text-lg font-medium">
            One page becomes a short fill-in-the-blank quiz. The mentor sees which words need more practice.
          </p>
          <div className="mt-7 flex flex-col gap-3 sm:flex-row">
            <Link to="/demo" className="btn btn-primary sm:min-w-52">Try the demo</Link>
            <Link to="/login" className="btn sm:min-w-40">Log in</Link>
          </div>
          <p className="mt-4 text-sm font-semibold text-muted">The demo needs no email or password. Free, with no ads and no tracking.</p>
        </div>
        <div className="box p-5 lg:p-7" aria-label="Example question">
          <p className="label mb-2">Question 2 of 5</p>
          <div className="mb-5 h-3 rounded-full border-[3px] border-ink bg-white">
            <div className="h-full w-1/4 rounded-full bg-sun" />
          </div>
          <p className="text-2xl leading-snug font-bold">
            Leaves contain a green pigment called <span className="inline-block min-w-24 border-b-[4px] border-ink">&nbsp;</span>.
          </p>
          <div className="field mt-5 flex items-center text-muted">Type the missing word</div>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <span className="btn btn-primary pointer-events-none">Check</span>
            <span className="btn pointer-events-none">I&apos;m not sure</span>
          </div>
        </div>
      </section>

      <section className="mt-12 lg:mt-20">
        <h2 className="label mb-4">How it works</h2>
        <ol className="grid gap-5 md:grid-cols-3">
          {STEPS.map((step, index) => (
            <li key={step.title} className="box p-5">
              <span className="grid h-10 w-10 place-items-center rounded-md border-[3px] border-ink bg-sun text-lg font-extrabold">{index + 1}</span>
              <h3 className="mt-3 text-xl font-extrabold">{step.title}</h3>
              <p className="mt-1 font-medium">{step.text}</p>
            </li>
          ))}
        </ol>
      </section>
    </Page>
  )
}
