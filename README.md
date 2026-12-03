# TutorBridge

TutorBridge is a free helper for a school student and a college mentor. The student photographs a textbook page or pastes the words. The app makes a short quiz from those words only. The mentor can check the quiz, see what was missed, and talk about that page. It is not a chat that invents a lesson.

This is a student project for Anveshana. It is a prototype. It is designed to align with India's DPDP Act. That is not a claim that it is compliant.

## Try the demo

No install and no Supabase project are required.

```bash
npm install
npm run dev
```

Open the site and press **Try the demo**. The same button is on the log-in page. One click opens a sample Class 8 student. A banner says **Demo mode, sample data**. Switch to the sample mentor or guardian from the banner. Nothing is saved. A refresh clears what you typed. The demo does not sign in to Supabase.

`npm run build && npm run preview` serves the same demo as a static site.

## What a 12-year-old can tell a jury about the AI

1. You give the app a page from your book.
2. The app reads the words. If a photo is too hard to read, it asks you to take it again. It does not guess the lesson.
3. It writes a few questions. Each answer has to be in a sentence from that page.
4. You can press "Show me where" and see that sentence.
5. Your mentor can change a question and mark that they checked it.
6. The screen says "Written by AI" on those answers.

The default helper is a pretend one called mock. It needs no key and it does not call the internet. A real company helper is only a stub until the owner turns it on. See `DECISIONS.md`.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Local site |
| `npm run test` | Unit tests |
| `npm run typecheck` | TypeScript |
| `npm run lint` | ESLint |
| `npm run build` | Static site in `dist/` |
| `npm run e2e` | Playwright smoke test at 360px wide |
| `npm run test:rls` | API checks against a running local Supabase |

## Supabase (only when you leave the demo)

Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. Never commit that file. Never put the service role key in a `VITE_` variable.

Local stack, after Docker is running:

```bash
supabase start
supabase db reset
npm run test:rls
```

`supabase/seed.sql` loads sample accounts. Student PINs and the adult password are written at the top of that file. They are for local demo only.

Edge Function secrets, set on the project, not in the browser:

- `AI_PROVIDER=mock`
- `GENERATION_DAILY_LIMIT=10`

`ingest-reading` must be deployed with JWT checks off. The config file already sets `verify_jwt` to false for that function.

## Deploy

The site is a static build. `vercel.json`, `netlify.toml`, and `public/_redirects` send unknown paths to `index.html`.

- Vercel, Netlify, or Cloudflare Pages: publish `dist` after `npm run build`.
- Leave the two `VITE_` variables empty if you only want the demo.
- Add them in the host's environment when a Supabase project is ready, then build again.

## Privacy in short

No ads. No analytics. Students have a username and a PIN, not an email address you collect from them. Page photos are not kept. Guardians can withdraw consent and ask for deletion. Details are on the Privacy page and in `DECISIONS.md`.
