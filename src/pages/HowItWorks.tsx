import { Link } from 'react-router-dom'
import { Page } from '../components/Layout'

const PARTS = [
  {
    title: 'Where mentors come from',
    points: [
      'Engineering college students who want to teach: NSS units, teaching and coding clubs, and service-learning programmes.',
      'A college coordinator shares the sign-up link. Mentors sign up with their college email and college name.',
      'A college email (like name@rvce.ac.in) gets a “Verified” badge. Only verified mentors are listed for students and see help requests.',
    ],
  },
  {
    title: 'Where students come from',
    points: [
      'A partner government school (Classes 6 to 10). The teacher is the bridge, not an app user.',
      'Way 1: the mentor makes a username and 6-digit PIN for each student and the teacher hands out the slips.',
      'Way 2: the teacher gives out a Class code. Students make their own username and PIN with that code.',
      'Students never give an email or a phone number.',
    ],
  },
  {
    title: 'How they find each other',
    points: [
      'Students find mentors: they see open classes (subject, class, day and time, the mentor’s first name and college, seats left) and tap “Ask to join”. The mentor says yes or no.',
      'Mentors find students: a student taps “Ask for help” and picks a subject. Verified mentors see only “A Class 7 student needs help with Science”. No name. The mentor invites, and the student says yes or no.',
      'A Class code from the teacher lets a student join straight away.',
    ],
  },
  {
    title: 'Where they teach',
    points: [
      'In a Live Class inside TutorBridge. The mentor taps “Start live class”. Everyone in that class gets a “Join live class” button and the link.',
      'Video, voice and a board the mentor writes on. Students’ cameras start off. The mentor can turn a student’s microphone off and end the class.',
      'Only the mentor and approved students of that class can join. Nothing is recorded.',
    ],
  },
  {
    title: 'Proof of the hours',
    points: [
      'When the mentor ends a live class, TutorBridge saves the real minutes and who came. It is marked “Verified live class”.',
      'Mentors can still log other sessions by hand. The certificate shows verified hours separately.',
      'A live class only counts if at least one student came and it lasted 5 minutes or more.',
    ],
  },
  {
    title: 'Safety rules',
    points: [
      'No private chat. No phone numbers, emails or contact details are ever shared between mentors and students.',
      'Mentors see a student’s first name only after the student joins their class.',
      'Students never see other students’ accounts. In a live class they see classmates’ first names only.',
      'No ads, no tracking, and photos of textbook pages never leave the phone.',
    ],
  },
]

export function HowItWorks() {
  return (
    <Page right={<Link to="/demo" className="btn btn-small">Try the demo</Link>}>
      <p className="label mb-2">How TutorBridge works</p>
      <h1 className="max-w-3xl text-4xl font-extrabold lg:text-5xl">College mentors meet school students in small weekly classes.</h1>
      <p className="mt-4 max-w-2xl text-lg font-medium">
        Colleges bring the mentors. Schools bring the students. TutorBridge connects them safely, gives them a live classroom, and turns each textbook page into practice.
      </p>
      <ol className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        {PARTS.map((part, index) => (
          <li key={part.title} className="box p-5">
            <span className="grid h-10 w-10 place-items-center rounded-md border-[3px] border-ink bg-sun text-lg font-extrabold">{index + 1}</span>
            <h2 className="mt-3 text-xl font-extrabold">{part.title}</h2>
            <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5 font-medium">
              {part.points.map((point) => <li key={point}>{point}</li>)}
            </ul>
          </li>
        ))}
      </ol>
      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <Link to="/demo/mentor/classes" className="btn btn-primary sm:min-w-64">See Classes in the demo</Link>
        <Link to="/login" className="btn sm:min-w-40">Log in</Link>
      </div>
    </Page>
  )
}
