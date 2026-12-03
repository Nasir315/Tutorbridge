# Decisions

## December 2026: the simple rebuild

The first version did too much and was hard to understand. This rebuild keeps one clear loop: photo, fill-in-the-blank quiz, mentor sees missed words.

- **Fill in the blanks only.** No multiple-choice-first quizzes and no random wrong options. Choices only appear when the student is stuck, and they come from the same page.
- **No AI.** OCR runs in the browser with Tesseract.js. Questions are made in `src/quiz` in the browser, so they are predictable, free and work without a server. No AI provider is chosen or called. (The plain rules were replaced by a word-ranking model in the final pass; see below.)
- **English only.** Kannada and the i18n layer were removed for now.
- **Two logins: student and mentor.** Parent/guardian accounts, admin, consent flows, evidence exports and verification pages were removed.
- **Removed completely:** the ESP32 / Curiosity Kit hardware part, token and runtime stats, speech, QR codes and charts.
- **Mentor screen does two things:** scores and missed words per student, and session logging with a PDF certificate of hours. The certificate is a record of logged time, not an official award. It makes no AICTE claim.
- **New schema.** One migration (`20261203160000_simple_schema.sql`) replaces the prototype migrations. No hosted database ran the old schema.
- **Demo is fully local.** `/demo` uses sample data in `localStorage`, so it works with no Supabase project. (Kept as "Way 1: Quick look"; own-name demo accounts were added in the final pass.) The sample people are Nasir (Class 7 student) and Aien (mentor).
- **Style:** boxed white cards, 3px black borders, hard offset shadows, yellow, black and red-orange on off-white. Phones get one column with the quiz buttons in a bar at the bottom. Laptops get two columns (question and answer, or evidence and answer) and a table for mentors.
- **Offline:** the app shell is a PWA. OCR files are cached the first time a photo is read.

## December 2026: Classes and Live Classes (added, nothing existing removed)

- **Classes are the meeting point.** A mentor makes a class (subject, class 6 to 10, weekly time, up to 12 seats). Each class has a 6-character join code (no look-alike letters) kept in its own table so only the mentor can read it.
- **Both directions of matching.** Students ask to join open classes (mentor approves). Mentors invite students from anonymous help requests (student accepts). A code from the teacher joins straight away. Subjects are a fixed list, so requests cannot carry personal text.
- **Verified mentors.** Verified = confirmed login email whose domain is in `college_domains` (`ac.in`, `edu.in`, `edu` to start). Only verified mentors are listed to students and see help requests. Unverified mentors can still teach students a school hands them by code. This is a simple signal, not identity proof; a college coordinator check can come later.
- **Mentors see class members like their own students.** `is_my_student()` now includes approved class members, so the existing dashboard shows their scores and they can be picked when logging a session. Pending and invited students stay hidden.
- **Students sign up with a code** through the `join-with-code` Edge Function (service role stays in the function). Mentor-made accounts still work as before.
- **Live classes use plain browser WebRTC in a mesh**, with Supabase Realtime private channels for signalling. No paid service and nothing recorded. Jitsi was not used: meet.jit.si needs a signed-in room creator and cuts embedded calls after 5 minutes.
- **Verified hours.** `end_live_class()` saves the session itself from server times and student check-ins (`mark_attendance`, about once a minute). Mentors cannot insert or edit `source = 'live'` sessions (restrictive RLS policies). Under 5 minutes or no students: nothing saved.
- **Names on video tiles come from the database** (`live_roster`), not from what a browser claims.
- **Mentor controls** (mute, board, end) are messages on the channel. "End" is double-checked against the database before students leave.
- **Demo:** `/demo/mentor/classes`, `/demo/student/classes`, `/demo/live/<room>`. Shared through `localStorage`; two tabs connect over `BroadcastChannel` with no STUN, so the demo makes no outside requests.
- **Entry points are small additions only:** a "Classes & Live Classes" button in the demo bar and a box on the demo home, a "Classes" button for logged-in users, a "How it works" footer link, a class-code link on the student login, and a College field on mentor sign-up.

## December 2026: final pass (word ranking, phone-photo OCR, demo accounts)

- **Blanks come from a word-ranking model, not simple rules.** Every word gets a score: TF-IDF (rarity from a 25,000-word wordfreq list times use on the page) + TextRank (PageRank over a word graph, window 4) + part of speech (compromise) + bonuses for the defined word, the sentence subject, names and dated numbers. Stop words are removed before scoring, so *on, as, the, is* can never be blanks. A minimum score means a weak sentence gets no question rather than a bad one. "Photosynthesis is an important process in a plant's life cycle." now blanks *Photosynthesis* (before: no question). TextRank was chosen over YAKE because it needs no tuning per page length and works well on short pages.
- **Why the word list is bundled, not fetched:** no outside requests, works offline. It is CC BY-SA 4.0 data (noted in the file header and README); it is loaded only when a quiz is made.
- **A quiet "Why this word?" line** shows after each answer, from the ranker's reasons. It is not shown before answering, so it does not give the word away.
- **OCR tuned on phone photos:** EXIF orientation, resize to ~2,400 px, grey, even out light, stretch contrast, deskew (±8°), Tesseract PSM 3 at 300 dpi. Grey beat a black-and-white threshold, and PSM 3 beat PSM 4 and 6 (PSM 6 fell to ~52% on the real photo), so neither is used. Measured on four camera-like synthetic photos and a CC BY-SA real photo from Wikimedia Commons.
- **Stray-word filter.** On a real photo of an open book, Tesseract's layout step is sensitive to tiny pixel differences and sometimes mixes letters from the facing page into lines. Doubtful words (short and unknown, unsure numbers, symbols) are dropped when they come in groups or Tesseract was unsure. In Chrome this raised precision on the real photo from 76.7% to 88.9%.
- **Camera first.** "Take a photo" opens the back camera (`capture="environment"`); "Upload a photo", "Type or paste the text" and "Use a sample page" remain. Progress shows three named steps and an overall percentage.
- **Demo accounts are stored in Netlify Blobs, not Netlify Database (changed, see "Runs within free tiers" below).** The first version used Netlify Database (Postgres). It bills compute-hours and bandwidth in credits, so it was replaced.
- **One function, `/api/demo/*`,** with the logic in `server/demoApi.ts` and a tiny storage interface in `server/blobStore.ts` (get, set with compare-and-set, delete). Unit tests and the local dev server run the exact same code on an in-memory store. Logins are a username + 6-digit PIN (scrypt-hashed) or a device token (stored as a SHA-256 hash). Rate limits use a salted hash of the IP, kept for one day. The salt is a random secret in the store unless `DEMO_HASH_SALT` is set.
- **Demo data is deleted after 7 days, lazily:** every read and write drops expired accounts (with their classes, scores and sessions) and old live-class values, so no scheduled function is needed. Every page of a demo account says "Demo data, deleted after 7 days" and has "Delete my demo data now".
- **Demo mentors are not "Verified".** They get a "Demo mentor" badge instead; a demo mentor sees only students who joined their classes or whom they added.
- **Demo live classes use HTTP polling for signalling** (every 3 seconds when calm, every second while connecting) through the same function, because Supabase Realtime is tied to real accounts. Verified minutes are computed by the server from student heartbeats, as in the real version. The server ends the room before the mentor's "end" message could be sent, so the client turns "the server says ended" into an end message.
- **Two clear demo paths** on `/demo`: "Way 1: Quick look (sample data, this browser only)" and "Way 2: Your own demo account (saved online)". The real Supabase login code was not changed.

## Known limits

- OCR works best on clear, straight, well-lit photos of printed English text. Students can fix the text before the quiz starts.
- The ranker picks the important word most of the time, but not always. Students can edit the text before the quiz.
- A mentor cannot reset a student's PIN in the app yet.
- Live video needs UDP between browsers. Strict networks need a TURN relay (self-hosted coturn), which is not set up. On the box used to build this, the browser policy blocks WebRTC UDP, so the automated test checks signalling, board, mute, end and attendance, and checks real video only with `LIVE_MEDIA=1`.
- A class member with a modified browser could send fake "mute" or board messages (end is checked with the server). Realtime does not tell us who sent each message.
- A student's username can be locked for 15 minutes by anyone who types 5 wrong PINs for it (there is no per-device limit yet).
- Quiz scores are sent by the student's browser, so a determined student could send a fake score.
- Unverified mentors can still make student accounts directly, as before.
- The Privacy page promises deletion on request; real accounts have no in-app delete button yet (demo accounts do).
- Demo accounts: PINs cannot be reset; the demo store and functions run in a US region (us-east-2), so requests from India take a little longer.

## December 2026: runs within free tiers

The owner's rule: everything is free, and there must be no chance of a surprise bill.

- **Plan facts (Netlify docs, checked on the live account):** the team "Nasir Azam's team" is on the credit-based **Free** plan (`type_name: Free`). Free is 300 credits a month with a *hard limit*: it cannot buy credits and has no auto-recharge, so running out pauses the site until the next cycle and never bills. Sources: [credit-based plans](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans/), [how credits work](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/how-credits-work/), [resume paused projects](https://docs.netlify.com/manage/accounts-and-billing/billing/resume-paused-projects/).
- **What uses credits:** production deploys (15 each), web requests (2 per 10,000), bandwidth (20 per GB), functions compute (10 per GB-hour, including scheduled and background functions) and Netlify Database (10 per compute-hour plus 20 per GB). Form submissions are free. Deploy previews and branch deploys are free. Netlify Blobs has no meter of its own in the pricing tables; its calls run inside functions, so they show up as function compute, requests and bandwidth only.
- **Why Blobs and not Supabase free for the demo:** Supabase would need the owner to make an account and a project, and a free Supabase project pauses after a week without use. Blobs needs nothing new. The real logins still use Supabase (free tier) and are unchanged.
- **Why not a database on Blobs-like terms?** Blobs has no queries and no transactions, so the demo API keeps its small data set in one JSON value and writes it back only if nobody else changed it (compare-and-set with ETags, retried on a conflict). The live-class messages live in a separate small value per class so they do not make the main one busy. This is fine for a demo (300 accounts at most, about 1 MB) and is not how the real product would store data; the real product uses Supabase.
- **Moving to Supabase later:** implement the three methods of `BlobStore`, or point the app's real-login mode at Supabase (already supported). Nothing else changes.
- **No scheduled function.** It would cost compute on every run and is not needed: expiry happens on reads and writes.
- **Cheaper live classes.** Polling went from every 0.9 s to every 3 s when calm (1 s while connecting or while the board moves), mic/camera reminders from every 4 s to every 20 s, and the dashboards poll every 10 to 15 s instead of 4 to 8 s. A calm class is about 25 requests a minute per person, measured in the end-to-end test.
- **Limits against abuse:** see the README. They cap storage, and Netlify's own rate limit (free on all plans) caps requests per visitor. A determined attacker can still use up the monthly credits and pause the demo until the next month; they cannot cause a charge.
- **Deploy sparingly:** every production deploy costs 15 of the 300 monthly credits.
- **Old database:** the `@netlify/database` package and the migration were removed from the code, so no new database is made. The one provisioned earlier is not deleted by code; deleting it is a manual step for the owner (Project > Data & Storage > Database > "Delete the database"; there is no CLI command for it).

## December 2026: demo reliability (the "Token expired" 500s)

- **Root cause, found in the Netlify function logs and reproduced against the live site:** `getStore()` copies the short-lived access token of the request it runs in. The function made its store once, at start-up, so a warm function kept using a token that expires after about 7 minutes. From then on every call on that instance failed with `BlobsInternalError ... Failed to decode token: Token expired` (HTTP 401 from Blobs) and the API turned it into a 500. That is why sign-up, End class and the classes page failed at random: whichever warm instance a request landed on. It was not eventual consistency or compare-and-set exhaustion.
- **Fix:** a new Blobs client for every request, and a failed storage call is retried (4 tries, growing wait) on another new client (`withRetries` in `server/blobStore.ts`). Reads stay `consistency: 'strong'`.
- **No more opaque 500s:** an unexpected storage error is a `503` with `retryable: true` and `retry-after`; compare-and-set retries went from 8 to 10 with jittered waits. A 401/403/404 that comes from a read which a newer write has since replaced is answered again from the newer value.
- **End class can be repeated:** every call (retry, second tap, two at once) returns the same summary and the verified hours are saved exactly once.
- **The website retries quietly:** `api()` re-sends reads (and calls that are safe to repeat) up to 3 times on a 5xx or a dropped connection, and any request after a 503 (the server did nothing). Only then does it show "The demo is busy for a moment. Please try again." Dashboards keep showing what they had through one failed refresh. The End class button stays usable after an error.
- **Tests:** `tests/helpers/flakyBlobs.ts` is a misbehaving store (random failures, stale reads, expired tokens). `tests/demo-api.test.ts` runs the whole flow on it with several seeds.
