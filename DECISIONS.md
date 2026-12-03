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

## Known limits

- OCR works best on clear, straight, well-lit photos of printed English text. Students can fix the text before the quiz starts.
- The rules pick good key words most of the time, but not always the best one. Students and mentors can edit the text.
- A mentor cannot reset a student's PIN in the app yet.
