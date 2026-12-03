# TutorBridge

College mentors help school students (Classes 6 to 10) learn from their own textbook.

1. **Snap a page.** The student takes a photo of an English textbook page, or pastes the text.
2. **Fill the blanks.** TutorBridge hides key words, one per sentence. The student types the word. Stuck? Four choices from the same page appear.
3. **Mentor helps.** The college mentor sees each student's scores and missed words, logs mentoring sessions and downloads a certificate of hours.

4. **Classes & Live Classes.** Mentors teach small weekly classes inside TutorBridge. When a live class ends, its real minutes and attendance are saved as verified hours.

Live demo (no login): https://tutorbridge-demo.netlify.app/demo · Classes: https://tutorbridge-demo.netlify.app/demo/mentor/classes

## How TutorBridge works (the pitch)

- **Where mentors come from:** engineering college students: NSS units, teaching and coding clubs, service-learning programmes. A college coordinator shares the sign-up link. Mentors sign up with their college name and college email. A confirmed email from a listed college domain (`ac.in`, `edu.in`, `edu` to start; editable in the `college_domains` table) gives a **Verified** badge.
- **Where students come from:** a partner government school (Classes 6 to 10). The teacher is the bridge, not an app user. Either the mentor makes a username + PIN for each student and the teacher hands out the slips, or the teacher hands out a **Class code** and students make their own username + PIN with it (`/join`). Students never give an email or phone number.
- **How they find each other (both ways):**
  - *Students find mentors:* they see open classes from verified mentors (subject, class, weekly time, mentor's first name and college, seats left) and tap **Ask to join**. The mentor says yes or no.
  - *Mentors find students:* a student taps **Ask for help** and picks a subject. Verified mentors see only "A Class 7 student needs help with Science", with no name. The mentor invites the student into a class with the same subject and class level, and the student says yes or no.
  - A Class code from the teacher lets a student in straight away (up to the seat limit).
- **Where they teach:** a **Live Class** inside TutorBridge. The mentor taps *Start live class*. Everyone in that class sees *Join live class* and the link (`/live/<room id>`). Video, voice and a board the mentor writes on. Students' cameras start off. The mentor can turn a student's mic off and end the class. Only the mentor and approved members can join. Nothing is recorded.
- **Proof of hours:** when the mentor ends a live class, the server saves the real minutes (first student in to last student seen, never longer than the room was open, at most 8 hours) and who came, marked **Verified live class**. A class with no students, or shorter than 5 minutes, saves nothing. Hand-logged sessions still work; the certificate shows verified hours separately.
- **Safety:** no private chat, no phone numbers, emails or contact details are ever exchanged. Mentors see a student's first name only after the student joins their class. Students never see other students' accounts; in a live class they see classmates' first names only.

The same explanation is in the app at `/how-it-works` (linked from the footer).

## How it works

- **No AI.** The photo is read in the browser with [Tesseract.js](https://github.com/naptha/tesseract.js) (free, open source). The OCR files are served from this site (`/ocr`), not a CDN.
- Simple rules then make the quiz (`src/quiz`): split into sentences, score words (terms after "called", repeated words, names, longer content words, numbers), skip small common words, blank one word per sentence, about 5 questions.
- Answers are checked kindly: case and spaces do not matter, plurals count, and one small typo is fine in words of 5+ letters.
- Choices are always other key words from the same page, of the same kind (names with names, numbers with numbers, naming words with naming words).
- Photos stay in memory on the device. They are never uploaded or saved.

## Accounts

Only two kinds of login:

- **Student:** username + 6-digit PIN made by their mentor. No email or phone.
- **Mentor:** email + password.

Supabase stores `mentors`, `students`, `quiz_attempts` (score and missed words) and `mentor_sessions`, plus (second migration) `classes`, `class_codes`, `class_members`, `help_requests`, `live_rooms`, `live_attendance`, `session_attendance` and `college_domains`. Joining, approving, inviting, starting and ending live classes go through database functions that check who is calling; the browser cannot write membership, rooms or "live" sessions directly. Row level security keeps each student to their own data and each mentor to their own students. Student logins go through the `student-login` Edge Function, which maps the username to an internal address and locks a username for 15 minutes after 5 wrong PINs. The service role key is only used inside Edge Functions.

If `VITE_SUPABASE_URL` is not set, the site still works: the demo runs fully in the browser and the Log in page says logins are off.

## Run it

```bash
npm install
npm run dev          # http://localhost:5173
npm test             # quiz maker, answer checker, choice picker, and RLS rules (both migrations) in PGlite
npm run typecheck && npm run lint && npm run build
npm run e2e          # Playwright, phone and laptop; uses a real photo through OCR
```

`npm run e2e` uses the system Chrome with a fake camera and microphone and saves screenshots to `/workspace/tutorbridge-shots` (Classes shots in `classes/`; set `SHOTS_DIR` to change it). The live class test opens a mentor tab and a student tab; set `LIVE_MEDIA=1` to also check that the video connects (needs a browser that allows WebRTC UDP). The test photo is made with `python3 scripts/make-test-page.py tests/fixtures/textbook-page.png`.

To use real logins, create a Supabase project, run `supabase db push`, deploy the functions (`supabase functions deploy create-student student-login join-with-code`), and set the two `VITE_` values from `.env.example`. Keep "Confirm email" on in Auth settings (the Verified badge depends on it), and in Realtime settings turn off "Allow public access" so live class channels are private and checked by the `realtime.messages` policies.

## Live classes: how the call works

- Browser WebRTC, free and open: every browser in the class connects straight to every other one (a "mesh"). Good for a mentor and a small group (classes have at most 12 seats; video works best with up to about 6 people on at once).
- Set-up messages go through a **private Supabase Realtime channel** `live:<room id>`. Its row level security policy only lets the room's mentor and approved members in while the room is live. In the demo, two tabs use `BroadcastChannel` instead, so nothing leaves the computer.
- STUN: `stun:stun.l.google.com:19302` by default (only helps browsers find each other; no video passes through it). Change it with `VITE_STUN_URLS`. Some strict school or mobile networks need a TURN relay; self-host [coturn](https://github.com/coturn/coturn) and set `VITE_TURN_URLS`, `VITE_TURN_USERNAME`, `VITE_TURN_CREDENTIAL`.
- Why not Jitsi: public meet.jit.si now needs the room creator to sign in, and embedding it in another site is cut off after 5 minutes. A self-hosted Jitsi server would work but costs a server; JaaS is paid.

## Privacy

No ads. No tracking. Students give no email or phone number. Photos never leave the device. TutorBridge is designed to align with India's DPDP Act.

Built by A Mohammad Nasir ©
