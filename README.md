# TutorBridge

College mentors help school students (Classes 6 to 10) learn from their own textbook.

1. **Snap a page.** The student takes a photo of an English textbook page, or pastes the text.
2. **Fill the blanks.** TutorBridge hides key words, one per sentence. The student types the word. Stuck? Four choices from the same page appear.
3. **Mentor helps.** The college mentor sees each student's scores and missed words, logs mentoring sessions and downloads a certificate of hours.

Live demo (no login): https://tutorbridge-demo.netlify.app/demo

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

Supabase stores four tables: `mentors`, `students`, `quiz_attempts` (score and missed words) and `mentor_sessions`. Row level security keeps each student to their own data and each mentor to their own students. Student logins go through the `student-login` Edge Function, which maps the username to an internal address and locks a username for 15 minutes after 5 wrong PINs. The service role key is only used inside Edge Functions.

If `VITE_SUPABASE_URL` is not set, the site still works: the demo runs fully in the browser and the Log in page says logins are off.

## Run it

```bash
npm install
npm run dev          # http://localhost:5173
npm test             # quiz maker, answer checker, choice picker, and RLS rules in PGlite
npm run typecheck && npm run lint && npm run build
npm run e2e          # Playwright, phone and laptop; uses a real photo through OCR
```

`npm run e2e` uses the system Chrome and saves screenshots to `/workspace/tutorbridge-shots` (set `SHOTS_DIR` to change it). The test photo is made with `python3 scripts/make-test-page.py tests/fixtures/textbook-page.png`.

To use real logins, create a Supabase project, run `supabase db push`, deploy the two functions (`supabase functions deploy create-student student-login`), and set the two `VITE_` values from `.env.example`.

## Privacy

No ads. No tracking. Students give no email or phone number. Photos never leave the device. TutorBridge is designed to align with India's DPDP Act.

Built by A Mohammad Nasir ©
