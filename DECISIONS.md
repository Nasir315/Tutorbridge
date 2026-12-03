# Decisions

Choices made while building. Open items are marked open. Nothing here is a legal claim.

## What this product is

A school student and a college mentor share one loop. The quiz is built only from the page the student supplied. The mentor checks it, sees mistakes, and gets plain talking points that are counted from those answers, not written by a model. A guardian turns the account on and can ask for it to be deleted.

## UI patterns looked at

Notes from public descriptions, not from copying screens, words, or pictures.

- Khan Academy Kids: one obvious next step, practice on a weak spot, and no timer or public rank. Their help pages also describe an offline set of activities. TutorBridge uses one "Keep going" action and effort badges only.
- Quizlet: study from material the learner already has, one card at a time.
- Duolingo: one question on the screen and an immediate yes or no. Streaks, hearts, and leagues were left out on purpose.
- Google Read Along: read-aloud on a cheap phone, with a clear stop when the language voice is missing. This app uses the browser speech API and says so when Kannada is missing. It does not assume a Kannada voice exists.
- DIKSHA: free, no ads, a visible language switch, and work tied to a textbook. No government mark is used.
- Quizizz: large answer buttons. Timers and leaderboards are not used.

Colours, the bridge mark, and Plus Jakarta Sans come from the old prototype. Noto Sans Kannada is added so Kannada letters do not depend on the phone having that font.

## Licences (free and open source)

Checked from each package's `package.json` or font licence file in this install.

| Piece | Licence |
| --- | --- |
| React, React DOM, React Router | MIT |
| Vite, Vitest, Tailwind CSS, @tailwindcss/vite, @vitejs/plugin-react | MIT |
| vite-plugin-pwa, workbox-build | MIT |
| @supabase/supabase-js | MIT |
| Recharts | MIT |
| TypeScript, Playwright | Apache-2.0 |
| ESLint, typescript-eslint, @eslint/js, globals | MIT |
| jsPDF, qrcode | MIT |
| Plus Jakarta Sans and Noto Sans Kannada via Fontsource | SIL Open Font License 1.1 |

Supabase's hosted free tier is the backend when the owner turns it on. Docker and the Supabase CLI are the local tools. No paid icon set and no analytics script. The project itself has no chosen licence yet. `package.json` is `private`. Open: the owner can name a licence later.

## Stack

React, Vite, TypeScript strict, React Router in library mode (a static SPA), Tailwind 4, Recharts on the kit and evidence screens only. AI and the service role stay in Edge Functions. The browser demo uses the same pure mock functions and does not call a provider.

`AI_PROVIDER` defaults to `mock`. `real` selects `supabase/functions/_shared/ai/real.ts`, which returns an error and does not call the network. Open: which real provider, after the owner checks under-18 terms. Adding one is that file plus one branch in `registry.ts`.

## Demo

One click on "Try the demo" (landing and log in). In-memory only. Refresh clears edits. No Supabase session and no Supabase read or write. Banner: "Demo mode, sample data".

Sample cast: Dev, Class 8; mentor Meera; guardian Anita. Three made-up pages (English science, English maths, Kannada science), quizzes whose quotes are on those pages, six weeks of attempts, two weak topics (Water and Fractions, 4 of the last 10 right), revision cards already due, a before/after chart, 12 notebook questions, three days of kit readings, and certificate `TB-DEMO-7K2P`. The sample PIN shown on the confirm card is `111111`. It is not an account.

The role switcher is student, mentor, and guardian. Admin stays on the real log-in path only, so the demo cannot browse account tools.

## Schema changes against the first list

Kept the tables from the brief, plus:

- Profile fields the brief's feature list needs: `username`, `college_name`, `verified`, `status`, `research_code`.
- `review_cards` for the 1, 3, and 7 day question rule. `topic_mastery` keeps accuracy only. A topic is weak only after 10 answers and only when fewer than 6 of those 10 are right.
- `quizzes.review_status`, `assigned`, and `pipeline` so a mentor can check a quiz and the "How it thinks" screen can show counts.
- `quiz_cache` with no student id. The key hashes the text plus language, class, subject, count, and difficulty. Clients cannot read it.
- `generation_events`, `safety_alerts` (no message body), `content_reports`, `login_guards`.
- `weekly_goals`: quizzes finished in a week, default 3.
- `assessments.minutes`.
- Curiosity Kit: `sensor_devices`, `sensor_readings`. No client insert. `ingest-reading` uses the service role.
- Sessions and certificates. Certificate rows also store `mentor_name`, `college_name`, and `public_opt_in` so the public check page does not join student data. A mentor opts in per certificate. Anonymous visitors can read only rows that opted in.

Soil labels: under 30 Dry, 30 to 70 OK, over 70 Wet.

Counted hours: a session counts after the student confirms with the PIN or the guardian confirms. Each UTC day counts at most 3 hours. The certificate button shows at 10 counted hours (`MIN_CERTIFICATE_HOURS`). The activity file says it does not award activity points. It does not mention AICTE points as something this app grants.

## Children's data

No ads, no analytics, no student email collected in the form. The auth user is `username@students.tutorbridge.invalid` with the PIN as the password, created by an Edge Function. Whether Supabase Auth accepts `.invalid` was not re-checked in this environment because local Supabase did not finish starting. Open if that insert fails: stop and change the domain only with the owner.

Images are not stored. The mock reader returns a practice page and the screen says the photo was not read. A real provider would still have to delete any temporary file. That path is untested here.

Self-harm text shows: "Please talk to a trusted adult. Your mentor has been asked to check on you." The alert row stores the kind, not the words.

Kannada UI strings and Kannada quiz explanations are drafts. Open: a Kannada speaker should review them before a pilot.

## Authorship of git commits

Author and committer are set to `Nasir315 <209900427+Nasir315@users.noreply.github.com>`. The environment's default identity is Cursor Agent, so each commit overrides it. A managed hook may add `Co-authored-by: Nasir315 <Nasir315@users.noreply.github.com>`. Hooks are not bypassed. No other co-author is added.

## Local Supabase

`supabase start` failed at first because container-to-container TCP timed out. Postgres was listening, but `iptables-legacy` had `FORWARD` policy `DROP` and did not accept the Supabase bridge. `sudo iptables-legacy -P FORWARD ACCEPT` fixed that on this machine. It is an environment fix, not a repo change. After that, CLI 3.5.0 applied both migrations and `seed.sql`.

`username@students.tutorbridge.invalid` with a 6-digit PIN worked: `create-student` as the seed admin, then `student-login`, then the seed user `dev` / `111111`.

## Tested in this environment

Final run, all exited 0:

- `npx tsc --noEmit`
- `npx eslint .`
- `npx vitest run`: 2 files, 20 tests.
- `npx playwright test`: 2 tests at 360×800 against the production preview. One walks the demo (home, revision, weak topics, PIN confirm, quiz hint / show-me-where / simpler / results, How it thinks, Ask why, safe experiment, unsafe refusal, Kannada read-aloud fallback, scan of a PNG, kit graphs, predict/measure/explain, data quiz, mentor edit and approve, note, weekly goal, worksheet minutes, evidence CSV, activity CSV and PDF, certificate PDF, print report, guardian withdraw and delete, `/verify/TB-DEMO-7K2P`, reset) and asserts no request URL contains `supabase.co` or port `54321`. The other loads the app, waits for the service worker, goes offline, reloads, and opens the demo.
- `supabase test db`: pgTAP file, 9 tests passed.
- `npm run test:rls`: 8 API checks passed.
- Direct calls on the local functions URL: `generate-quiz` returned 5 questions; `ingest-reading` returned 200, 401, 429, and 400 for a temperature of 99. An anonymous client could read a public certificate row and could not read a private one.

## Not tested here

- A physical ESP32, and whether the example GPIO numbers match a particular board.
- The 60 second kit refresh timer (the button that switches 6 hours / 3 days was clicked).
- Speech audio itself. The missing-Kannada-voice note was shown. A phone with a Kannada voice was not used.
- The live (non-demo) screens in a browser. Login and the functions above were called through the API.
- There is no separate `issue-certificate` Edge Function. The demo downloads a PDF in the browser. The local check inserted a certificate with the service role and read it back through row level security.
