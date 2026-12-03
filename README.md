# TutorBridge

College mentors help school students (Classes 6 to 10) learn from their own textbook.

1. **Snap a page.** A student takes a photo of a textbook page with the phone camera (or pastes the text).
2. **Fill the blanks.** TutorBridge ranks every word on the page and hides the most important ones. The student types the missing word. Stuck? Choices of the same kind, from the same page, appear.
3. **A mentor helps.** A college mentor sees each student's scores and missed words, teaches small weekly classes in a live class inside TutorBridge, and gets verified hours and a certificate.

**Live demo:** https://tutorbridge-demo.netlify.app/demo

---

## Contents

- [How TutorBridge is different from ChatGPT](#how-tutorbridge-is-different-from-chatgpt)
- [How mentors and students find each other](#how-mentors-and-students-find-each-other)
- [Features](#features)
- [The two demos](#the-two-demos)
- [How the word ranking works](#how-the-word-ranking-works)
- [How reading a photo works (OCR)](#how-reading-a-photo-works-ocr)
- [Privacy](#privacy)
- [Free and open-source stack](#free-and-open-source-stack)
- [Run it locally](#run-it-locally)
- [Tests](#tests)
- [Deploy on Netlify](#deploy-on-netlify)
- [Supabase setup (real logins)](#supabase-setup-real-logins)
- [Environment variables](#environment-variables)
- [2-minute demo script](#2-minute-demo-script)
- [Known limitations](#known-limitations)
- [Credits](#credits)

## How TutorBridge is different from ChatGPT

| | TutorBridge | A general AI chatbot |
|---|---|---|
| What it works from | Only the student's own textbook page | Anything on the internet, and it can make things up |
| What the student does | Recalls the word themselves (fill in the blank), with evidence from the page | Gets answers written for them |
| AI service | None. Rules and a small word-ranking model run in the browser | Sends text to a remote AI model |
| Cost and data | Free. The photo never leaves the phone | Needs an account, sends what you type to a company |
| People | A real college mentor sees missed words and teaches a live class | No human in the loop |
| Predictable | The same page always gives the same quiz, and each blank says why it was picked | Answers change from one try to the next |

TutorBridge makes **no external AI calls** at all.

## How mentors and students find each other

- **Where mentors come from:** engineering college students from NSS units, teaching and coding clubs, and service-learning programmes. A college coordinator shares the sign-up link. A mentor signs up with a college name and college email. A confirmed email from a listed college domain (`ac.in`, `edu.in`, `edu` to start, editable in the `college_domains` table) gives a **Verified** badge.
- **Where students come from:** a partner government school, Classes 6 to 10. The teacher is the bridge, not an app user. Either the mentor makes a username + PIN for each student and the teacher hands out the slips, or the teacher shares a **class code** and students make their own username + PIN with it (`/join`). Students never give an email or phone number.
- **Both directions:**
  - *Students find mentors:* they see open classes from verified mentors (subject, class, weekly time, the mentor's first name and college, seats left) and tap **Ask to join**. The mentor says yes or no.
  - *Mentors find students:* a student taps **Ask for help** and picks a subject. Verified mentors see only "A Class 7 student needs help with Science", with no name. The mentor invites that student into a matching class, and the student says yes or no.
  - A class code from the teacher lets a student in straight away, up to the seat limit.
- **Where they teach:** a **Live Class** inside TutorBridge, with video, voice and a board the mentor writes on. Students' cameras start off. The mentor can turn a student's mic off and end the class. Only the mentor and approved students can join. Nothing is recorded.
- **Proof of hours:** when the mentor ends a live class, the server saves the real minutes and who came, marked **Verified live class**. The PDF certificate shows verified hours separately from hand-logged ones.
- **Safety:** no private chat, and no phone numbers or emails are ever exchanged. A mentor sees a student's first name only after the student joins their class.

The same explanation is in the app at `/how-it-works`.

## Features

**Students**
- Photo of a page with the phone camera (or upload a photo, type or paste the text, or use a sample page). Clear progress while the page is read: *Straightening and brightening the photo → Getting the word reader ready → Reading the words*.
- Check and fix the words read from the photo before the quiz starts. A warning appears when the photo was hard to read.
- Fill-in-the-blank quiz: about 5 questions, one blank per sentence. Kind answer checking: case and spaces do not matter, plurals count, one small typo is fine in longer words.
- Stuck? "I'm not sure" shows choices of the same kind (names with names, numbers with numbers) taken from the same page.
- After each answer: the evidence sentence, and a quiet **"Why this word?"** line, for example *"Why this word? the sentence explains it, a special subject word"*.
- Results with the missed words. Scores are saved so the mentor can see them.
- Classes: see open classes, ask to join, join with a code, ask for help, accept invites, join a live class.

**Mentors**
- Scores and missed words for every student, and the words each student should practise.
- Add a student with a username + PIN (no email or phone).
- Classes: make a class, share its join code, approve requests, invite students from anonymous help requests.
- Live classes: start, see who joined, write on the board, mute a student, end the class.
- Sessions & hours: verified live-class hours plus hand-logged sessions, and a PDF certificate of hours.

**Everyone**
- Works on phones and laptops; installable as an app (PWA), with the app shell offline.
- Footer on every page: *Built by A Mohammad Nasir ©*.

## The two demos

The demo page (`/demo`) shows two clearly labelled ways to try TutorBridge:

| | Way 1: Quick look | Way 2: Your own demo account |
|---|---|---|
| Who you are | Sample people: Nasir (student, Class 7) and Aien (mentor) | A student or mentor **with your own first name** |
| Where data lives | Only in this browser (`localStorage`). Nothing is sent to a server | Online, in the demo store (Netlify Blobs: a free key-value store, no database) |
| Across devices | No | Yes. Log in on another phone or laptop with your username + 6-digit PIN |
| Live classes | Two tabs of one browser (`BroadcastChannel`) | Two different devices |
| How long | Until you reset it | **Demo data, deleted after 7 days** (or right away with "Delete my demo data now") |

**Demo account rules:**
- A student gives only a **first name and a class** (and optionally a class code). A mentor gives only a first name.
- After sign-up the app shows a **username** (for example `asha338`) and a **6-digit PIN** once. This device stays logged in with a device token.
- Names are checked (a first name or nickname, 2 to 20 letters) and every field has a length limit.
- Light limits so nobody can use up the free allowance: up to 30 new accounts per network per hour, 150 a day and 300 at one time, 40 saved quizzes per student, small request sizes, Netlify's own per-visitor rate limit, and slow-down after wrong PINs (per username and per network).
- A demo mentor sees only students who joined one of their classes, or students they added. Demo mentors show a **Demo mentor** badge, not "Verified".
- Everything an account made is deleted 7 days after it was created (old demo data is dropped the next time anyone uses the demo, so no scheduled job or cron is needed).

The real Supabase logins (`/login`) are separate and unchanged.

## How the word ranking works

Every word in every sentence gets a score; the best word in a sentence becomes its blank (`src/quiz/rank.ts`). It all runs in the browser, with no AI service.

1. **Stop words are never scored.** Small words like *on, as, the, is, of, and, it, was* are removed before ranking, along with common verbs and words like *very* or *also*. They can never be blanks.
2. **TF-IDF.** How rare the word is in everyday English (inverse document frequency from a 25,000-word frequency list) times how often this page uses it. *Photosynthesis* is rare in everyday English but used on the page, so it scores high; *process* is common, so it scores low.
3. **TextRank.** A word graph of the page (words within 4 places of each other are linked), scored with PageRank. Words linked to many other key words are more central to the page.
4. **Part of speech** (the open-source *compromise* tagger). Naming words, names and numbers can be blanks. Describing words only score a little. Verbs are skipped.
5. **Bonuses** for the word a sentence defines ("*X is …*", "*called X*", "*known as X*"), the subject of the sentence, names, and years or numbers with units. At most 2 number blanks per quiz.
6. **Guards.** Words that look like OCR slips (for example *tion*, *knowhim*, *didnt*) are never blanks. A word that scores below a minimum is not used, so a weak sentence gets no question instead of a bad one. The same word is not blanked twice.
7. **Choices** are other high-ranked words of the same kind from the same page.

**Before and after** (the old picker used simple rules):

| Page | Old blanks | New blanks |
|---|---|---|
| "Photosynthesis is an important process in a plant's life cycle." | *(no question)* | **Photosynthesis** (choices: life, photosynthesis, process) |
| Electricity (Class 10) | electric, ammeter, difference, current, resistance | current, ampere, ammeter, difference, conductor |
| Constitution (Class 8) | Constitution, Committee, State, Equality, government | Constitution, Ambedkar, Rights, Equality, India |
| Soil (Class 7) | rocks, weathering, topsoil, soil, erosion | Soil, weathering, topsoil, Humus, winds |
| How plants make food (Class 7) | photosynthesis, leaves, chlorophyll, stomata, plant | plants, photosynthesis, chlorophyll, stomata, glucose |

Unit tests (`tests/rank.test.ts`) check paragraphs from Classes 6 to 10 (science, maths, history, civics, geography, English): the expected key words are picked, and *on, as, the, is* and other small words are never blanks.

## How reading a photo works (OCR)

All in the browser with [Tesseract.js](https://github.com/naptha/tesseract.js) (English). The OCR files are served from this site (`/ocr`), never from a CDN. The photo stays in memory on the device and is never uploaded or saved.

1. **Upright:** follows the phone's EXIF orientation (a sideways photo is turned the right way).
2. **Resize** so the long side is about 2,400 pixels.
3. **Grey, even out light and shadows, stretch contrast.**
4. **Straighten** a tilted page (up to 8°) by finding the angle where the text lines are sharpest.
5. **Read** with Tesseract, automatic page layout (PSM 3), at 300 dpi.
6. **Clean:** drop unsure lines, page numbers, figure captions and chapter headers; drop stray words from the edge of the photo (often letters from the facing page); join words split with a hyphen.

**Measured accuracy** (words of the real text that were read correctly; `npm run ocr:bench`):

| Photo | Raw photo | TutorBridge |
|---|---|---|
| Phone photo, good light | 100% | 100% |
| Phone photo, tilted 5.6° with a shadow | 25.8% | 100% |
| Phone photo, dim and blurry | 98.9% | 100% |
| Phone photo, sideways (EXIF) | 90.9% | 100% |
| Real photo of a printed paperback page (cropped) | 94.1% | 96.8% |
| Real photo of an open paperback (whole photo, facing page visible) | 0% | 95.0% |

In Chrome (Playwright), the whole real paperback photo reads 95.0% of words, and 88.9% of the words it outputs are right. Each photo takes about 2 to 4 seconds on a laptop; phones are slower. The real test photo is "Inside of a WWII Armed Services Edition" by UnifiedFunctionality, Wikimedia Commons, CC BY-SA 4.0 (see `tests/fixtures/photos/LICENSES.md`).

## Privacy

- **Photos stay on the phone.** Words are read inside the browser; the photo is never uploaded or saved.
- **Students:** a first name, a username, the class, quiz scores and missed words. No email, phone number or surname.
- **Mentors:** a name, a college email and the sessions they log.
- **Live classes are not recorded.** Video and voice go straight between the browsers.
- **Demo accounts:** only a first name, class, scores, classes and live-class minutes, deleted after 7 days. Rate limits use a hashed network address, kept for one day.
- **No ads, no tracking, no AI services.** Data is not sold or shared.
- TutorBridge is **designed to align with India's DPDP Act**. It is not certified or audited for compliance, and it makes no AICTE claim: the certificate is a record of hours, not an official award.

## Free and open-source stack

| Part | What | Licence |
|---|---|---|
| App | React 19, Vite, TypeScript, Tailwind CSS 4, React Router | MIT |
| Offline app | vite-plugin-pwa (Workbox) | MIT |
| OCR | Tesseract.js 7 with the `eng` model | Apache-2.0 |
| Part-of-speech tagging | compromise 14 | MIT |
| Word frequency list | Generated from wordfreq 3 data (`src/quiz/data/wordFrequency.ts`) | Data CC BY-SA 4.0 (code Apache-2.0) |
| PDF certificate | jsPDF | MIT |
| Real logins and data | Supabase (Postgres, Auth, Realtime, Edge Functions); free tier | Apache-2.0 (open source) |
| Demo accounts | Netlify Functions + Netlify Blobs (key-value store) | Netlify Free plan |
| Live classes | Browser WebRTC (mesh), public STUN; optional self-hosted coturn | Open standards / BSD |
| Tests | Vitest, Playwright, PGlite | MIT / Apache-2.0 |

## Runs within free tiers

Everything runs on free plans, and **nothing here can send a bill**. The Netlify team is on the credit-based **Free** plan: 300 credits a month, a hard limit, no way to buy more, no auto-recharge. If the credits ran out, the site would pause until the next month; it would not charge anyone ([how credits work](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/how-credits-work/), [resume paused projects](https://docs.netlify.com/manage/accounts-and-billing/billing/resume-paused-projects/)).

| What | Cost on the Free plan | Used here |
|---|---|---|
| Production deploy | 15 credits each (deploy previews and branch deploys: 0) | Deploy on purpose: about 20 a month is the whole allowance |
| Web requests | 2 credits per 10,000 | Pages, files and every `/api/demo` call |
| Bandwidth | 20 credits per GB | The app is about 0.3 MB; the OCR files (about 4.5 MB) are downloaded once per device and cached for a week |
| Functions compute | 10 credits per GB-hour | One short function, `/api/demo/*`; no scheduled or background functions |
| Netlify Blobs | No separate meter (its calls run inside the function) | The demo's data: about 1 MB at most, because of the caps |
| Netlify Database | 10 credits per compute-hour plus bandwidth | **Not used** |
| Forms, Identity, AI Gateway, Edge Functions | - | Not used |

**What keeps it small**
- No database and no timers. One `state` value holds all demo accounts and each live class has its own small value. Writes use compare-and-set, so two people writing at once never lose data.
- Live classes check for new set-up messages every 3 seconds when the room is calm (every second for 10 seconds while people are connecting, 8 seconds in a background tab). A calm class costs each person about 25 requests a minute, down from about 80.
- Limits: 300 live demo accounts, 150 new accounts a day, 30 an hour per network, 40 quizzes per student, 10 classes per mentor, 60 sessions per mentor, 16 KB request bodies (64 KB for live-class messages), and 600 requests a minute per visitor (Netlify's own rate limit, free on every plan).
- Demo data older than 7 days is dropped the next time anyone uses the demo.

**Estimate for a pitch week** (50 demo users, 10 live classes of 30 minutes with 3 people each):

| Part | Amount | Credits |
|---|---|---|
| Live-class requests | about 22,500 | 4.5 |
| Dashboards and sign-ups | about 7,000 | 1.4 |
| Page and file requests | about 2,000 | 0.4 |
| Function compute (about 30,000 runs, about 0.1 s each, 1 GB) | about 0.8 GB-hour | 8 |
| Bandwidth (50 visitors, with the OCR files) | about 0.3 GB | 6 |
| **Total** | | **about 20 of 300** |

The deploys come on top: 15 credits each. Check **Usage & billing** in Netlify before a pitch. If the site ever shows "Site not available", the monthly credits are used up and it comes back by itself at the start of the next month.

## Run it locally

```bash
npm install
npm run dev          # http://localhost:5173
```

- Without any `.env`, the quick-look demo works fully and the real Log in page says logins are off.
- **Demo accounts work locally too:** `npm run dev` and `npm run preview` serve `/api/demo/*` from an in-memory store with the same code as the Netlify function (`server/localDemoApi.ts`). Data is lost when the server stops.
- `netlify dev` also works if you use the Netlify CLI; it uses a local sandboxed Blobs store.

## Tests

```bash
npm run typecheck
npm run lint
npm test             # unit tests: ranking, quiz, OCR on photos, Supabase RLS rules in PGlite, demo API on an in-memory store (including the free-tier limits)
npm run build
npm run e2e          # Playwright on phone (390×844) and laptop (1440×900) sizes, with the local preview
BASE_URL=https://tutorbridge-demo.netlify.app npm run e2e   # the same tests against the live site
npm run ocr:bench    # OCR accuracy table
```

- E2E tests use the system Chrome with a fake camera and microphone. Screenshots go to `/workspace/tutorbridge-shots` (set `SHOTS_DIR` to change it).
- `tests/e2e/accounts.spec.ts` uses two separate browsers (two devices): a mentor and a student make demo accounts with their own names, the student turns a phone photo into a quiz, the mentor sees the scores, the student logs in on a third device, and they go through join by code, help request → invite, ask to join → approve, a live class, verified hours and the certificate. On the live site it uses its own class level and time slots and deletes its accounts at the end.
- Live video needs UDP between browsers. Set `LIVE_MEDIA=1` to also check real video frames on a machine that allows WebRTC.
- Test photos are made with `python3 scripts/make-phone-photos.py` and `python3 scripts/make-test-page.py`.

## Deploy on Netlify

1. Create a Netlify site from this repo. `netlify.toml` sets `npm run build` and publishes `dist`.
2. Nothing else to set up and nothing to provision: the demo's data goes in Netlify Blobs, which is built in and needs no package, migration or database. (An earlier version used Netlify Database, which costs credits. It was removed. See [Runs within free tiers](#runs-within-free-tiers).)
3. Functions: `netlify/functions/demo.mts` serves `/api/demo/*`. There is no scheduled function: demo data older than 7 days is dropped on the next use.
4. For real logins, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in the site's environment variables (see below).
5. Keep the production site public: no password protection is needed for the demo.

Each production deploy costs 15 of the Free plan's 300 monthly credits, so deploy on purpose (see below). Never put the Supabase service role key, the database URL or any deploy token in the repo or in a `VITE_` variable.

## Supabase setup (real logins)

1. Create a free Supabase project.
2. `supabase link` and `supabase db push` (runs `supabase/migrations`).
3. `supabase functions deploy create-student student-login join-with-code`.
4. Auth settings: keep **Confirm email ON** (the Verified badge depends on a confirmed college email).
5. Realtime settings: turn **"Allow public access" OFF**, so live-class channels are private and checked by the `realtime.messages` policies.
6. Put the project URL and anon key in the site's environment variables.

Student logins go through the `student-login` Edge Function (username → internal address; a username locks for 15 minutes after 5 wrong PINs). The service role key is only used inside Edge Functions, never in the browser. Row level security keeps each student to their own data and each mentor to their own students.

## Environment variables

All names are listed in [`.env.example`](.env.example). Copy it to `.env.local` for local use; never commit real values.

| Name | Where | Needed? |
|---|---|---|
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Browser (public by design; RLS is the boundary) | Only for real logins |
| `VITE_STUN_URLS` | Browser | Optional; default `stun:stun.l.google.com:19302` |
| `VITE_TURN_URLS`, `VITE_TURN_USERNAME`, `VITE_TURN_CREDENTIAL` | Browser | Optional; a self-hosted coturn relay for strict networks |
| `DEMO_HASH_SALT` | Netlify Functions only | Optional; otherwise a random secret is made and kept in Netlify Blobs |

## 2-minute demo script

Use a laptop (mentor) and a phone (student). Have a textbook page ready.

1. **(0:00) Landing.** Open https://tutorbridge-demo.netlify.app. "College mentors help school students learn from their own textbook. No AI service, free, and the photo never leaves the phone."
2. **(0:15) Mentor, laptop.** *Try the demo → Way 2 → Make a mentor account*, first name only. Show the username + PIN. Open *Classes & Live Classes*, make *Science · Class 7*, read out the 6-letter class code.
3. **(0:35) Student, phone.** *Try the demo → Make a student account*: first name, Class 7, the class code. Point at "Demo data, deleted after 7 days".
4. **(0:50) Photo.** *Take a photo* of the textbook page. Show the progress steps, then the words read from the page. Tap *Make my quiz*.
5. **(1:10) Quiz.** Answer one right. On the next, tap *I'm not sure* to show choices from the same page. Point at "Why this word?". Finish and show the score.
6. **(1:30) Mentor sees it.** On the laptop, *Students*: the student's score and the words to practise.
7. **(1:40) Live class.** *Start live class* on the laptop; on the phone, *Join live class*. Write on the board, then *End class*. Show *Sessions & hours* with **Verified live class**, and download the certificate.

No second device? Use **Way 1: Quick look** with the sample people, and open the mentor and student in two tabs for the live class.

## Known limitations

- OCR is best on clear, printed English pages. Handwriting, very dark photos and pages with lots of pictures read poorly. Students can fix the text before the quiz.
- On a whole photo of an open book, a few stray letters from the facing page can still get through; cropping to one page helps.
- The ranker picks the important word most of the time, but not always. It is tuned for English textbooks, Classes 6 to 10.
- The word-ranking code and word list are about 0.55 MB, loaded only when a quiz is made. The OCR engine and English model are about 6.7 MB, downloaded the first time a photo is read and then cached.
- Live video needs UDP between browsers. Strict school or mobile networks need a TURN relay (self-hosted coturn), which is not set up. Video works best with up to about 6 people.
- Demo accounts: the PIN is shown once and cannot be reset; the demo store and functions run in a US region, so each request takes a little longer from India; demo live classes check for new set-up messages every 3 seconds when calm (every second while connecting).
- Quiz scores are sent by the student's browser, so a determined student could send a fake score.
- In real (Supabase) live classes, a modified browser could send fake mute or board messages (ending a class is checked with the server).
- A mentor cannot reset a real student's PIN in the app yet. The Privacy page promises deletion on request; real accounts have no in-app delete button yet (demo accounts do).

## Credits

Built by A Mohammad Nasir ©

- OCR: Tesseract.js (Apache-2.0). Part of speech: compromise (MIT).
- Word frequencies: wordfreq by Robyn Speer and contributors, data CC BY-SA 4.0.
- Test photo: "Inside of a WWII Armed Services Edition" by UnifiedFunctionality, Wikimedia Commons, CC BY-SA 4.0.
