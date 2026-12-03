# Decisions

## December 2026: the simple rebuild

The first version did too much and was hard to understand. This rebuild keeps one clear loop: photo, fill-in-the-blank quiz, mentor sees missed words.

- **Fill in the blanks only.** No multiple-choice-first quizzes and no random wrong options. Choices only appear when the student is stuck, and they come from the same page.
- **No AI.** OCR runs in the browser with Tesseract.js. Questions are made by plain rules in `src/quiz`, so they are predictable, free and work without a server. No AI provider is chosen or called.
- **English only.** Kannada and the i18n layer were removed for now.
- **Two logins: student and mentor.** Parent/guardian accounts, admin, consent flows, evidence exports and verification pages were removed.
- **Removed completely:** the ESP32 / Curiosity Kit hardware part, token and runtime stats, speech, QR codes and charts.
- **Mentor screen does two things:** scores and missed words per student, and session logging with a PDF certificate of hours. The certificate is a record of logged time, not an official award. It makes no AICTE claim.
- **New schema.** One migration (`20261203160000_simple_schema.sql`) replaces the prototype migrations. No hosted database ran the old schema.
- **Demo is fully local.** `/demo` uses sample data in `localStorage`, so it works with no Supabase project.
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

## Known limits

- OCR works best on clear, straight, well-lit photos of printed English text. Students can fix the text before the quiz starts.
- The rules pick good key words most of the time, but not always the best one. Students and mentors can edit the text.
- A mentor cannot reset a student's PIN in the app yet.
- Live video needs UDP between browsers. Strict networks need a TURN relay (self-hosted coturn), which is not set up. On the box used to build this, the browser policy blocks WebRTC UDP, so the automated test checks signalling, board, mute, end and attendance, and checks real video only with `LIVE_MEDIA=1`.
- A class member with a modified browser could send fake "mute" or board messages (end is checked with the server). Realtime does not tell us who sent each message.
- A student's username can be locked for 15 minutes by anyone who types 5 wrong PINs for it (there is no per-device limit yet).
- Quiz scores are sent by the student's browser, so a determined student could send a fake score.
- Unverified mentors can still make student accounts directly, as before.
- The Privacy page promises deletion on request; there is no in-app delete button yet.
