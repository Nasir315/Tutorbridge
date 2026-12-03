-- Demo accounts only. Passwords and PINs are sample values for local use.
-- Students: dev / 111111, asha / 222222, imran / 333333, lata / 444444
-- Adults share the password DemoPass123
-- Emails use the reserved .invalid domain so they are not real mailboxes.

create or replace function public._seed_user(uid uuid, email text, password text)
returns void
language plpgsql
security definer
set search_path = auth, public, extensions
as $$
begin
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token
  ) values (
    '00000000-0000-0000-0000-000000000000',
    uid,
    'authenticated',
    'authenticated',
    email,
    extensions.crypt(password, extensions.gen_salt('bf')),
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{}'::jsonb,
    now(),
    now(),
    '',
    '',
    '',
    ''
  );
  insert into auth.identities (
    id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at
  ) values (
    gen_random_uuid(),
    uid,
    jsonb_build_object('sub', uid::text, 'email', email),
    'email',
    uid::text,
    now(),
    now(),
    now()
  );
end;
$$;

select public._seed_user('11111111-1111-4111-8111-111111111111', 'admin@admins.tutorbridge.invalid', 'DemoPass123');
select public._seed_user('22222222-2222-4222-8222-222222222222', 'meera@mentors.tutorbridge.invalid', 'DemoPass123');
select public._seed_user('33333333-3333-4333-8333-333333333333', 'rohan@mentors.tutorbridge.invalid', 'DemoPass123');
select public._seed_user('55555555-5555-4555-8555-555555555551', 'anita@guardians.tutorbridge.invalid', 'DemoPass123');
select public._seed_user('55555555-5555-4555-8555-555555555552', 'ravi@guardians.tutorbridge.invalid', 'DemoPass123');
select public._seed_user('44444444-4444-4444-8444-444444444441', 'dev@students.tutorbridge.invalid', '111111');
select public._seed_user('44444444-4444-4444-8444-444444444442', 'asha@students.tutorbridge.invalid', '222222');
select public._seed_user('44444444-4444-4444-8444-444444444443', 'imran@students.tutorbridge.invalid', '333333');
select public._seed_user('44444444-4444-4444-8444-444444444444', 'lata@students.tutorbridge.invalid', '444444');

insert into public.profiles (id, role, display_name, username, language, class_level, college_name, verified, status, research_code) values
  ('11111111-1111-4111-8111-111111111111', 'admin', 'Admin', null, 'en', null, null, true, 'active', 'RADMIN1'),
  ('22222222-2222-4222-8222-222222222222', 'mentor', 'Meera', null, 'en', null, 'RV College of Engineering', true, 'active', 'RMEERA1'),
  ('33333333-3333-4333-8333-333333333333', 'mentor', 'Rohan', null, 'en', null, null, false, 'active', 'RROHAN1'),
  ('55555555-5555-4555-8555-555555555551', 'guardian', 'Anita', null, 'en', null, null, false, 'active', 'RANITA1'),
  ('55555555-5555-4555-8555-555555555552', 'guardian', 'Ravi', null, 'kn', null, null, false, 'active', 'RRAVI01'),
  ('44444444-4444-4444-8444-444444444441', 'student', 'Dev', 'dev', 'en', 9, null, false, 'active', 'R4F91A'),
  ('44444444-4444-4444-8444-444444444442', 'student', 'Asha', 'asha', 'kn', 7, null, false, 'active', 'R7C20B'),
  ('44444444-4444-4444-8444-444444444443', 'student', 'Imran', 'imran', 'en', 8, null, false, 'active', 'R1D88E'),
  ('44444444-4444-4444-8444-444444444444', 'student', 'Lata', 'lata', 'kn', 6, null, false, 'pending_consent', 'R9A33C');

insert into public.guardians_children (guardian_id, student_id) values
  ('55555555-5555-4555-8555-555555555551', '44444444-4444-4444-8444-444444444441'),
  ('55555555-5555-4555-8555-555555555551', '44444444-4444-4444-8444-444444444442'),
  ('55555555-5555-4555-8555-555555555552', '44444444-4444-4444-8444-444444444443');

insert into public.consents (guardian_id, student_id, purpose, granted_at)
select guardian_id, student_id, purpose, now()
from public.guardians_children
cross join (
  values
    ('Create my child''s learning account'),
    ('Use text from my child''s textbook page to make quizzes'),
    ('Let the assigned mentor see progress')
) as purposes(purpose);

insert into public.mentor_assignments (mentor_id, student_id, active) values
  ('22222222-2222-4222-8222-222222222222', '44444444-4444-4444-8444-444444444441', true),
  ('22222222-2222-4222-8222-222222222222', '44444444-4444-4444-8444-444444444442', true),
  ('33333333-3333-4333-8333-333333333333', '44444444-4444-4444-8444-444444444443', true),
  ('33333333-3333-4333-8333-333333333333', '44444444-4444-4444-8444-444444444444', true);

insert into public.subjects (id, name) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'Maths'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 'Science'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3', 'English'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4', 'Social Science');

insert into public.topics (id, subject_id, name, class_level, curated) values
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 'Water', 7, true),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'Fractions', 8, true);

insert into public.source_texts (id, student_id, text, language, class_level, subject_id, image_deleted_at, hash)
values (
  '77777777-7777-4777-8777-777777777771',
  '44444444-4444-4444-8444-444444444441',
  'Plants take in water through their roots. The water moves up the stem to the leaves. Leaves use sunlight, water, and air to make food. This making of food is called photosynthesis. Tiny openings on the leaf let air in. They are called stomata. Extra water can leave the plant as water vapour. That loss of water is called transpiration. A plant that gets no water will wilt. Its stem becomes soft and the leaves droop.',
  'en',
  9,
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
  now(),
  'seed-plant-page'
);

insert into public.quizzes (id, source_text_id, created_by, settings, pipeline, review_status, assigned, reviewed_at, reviewed_by)
values (
  '88888888-8888-4888-8888-888888888881',
  '77777777-7777-4777-8777-777777777771',
  '44444444-4444-4444-8444-444444444441',
  '{"classLevel":9,"subject":"Science","language":"en","count":5,"difficulty":"easy","from":"paste"}'::jsonb,
  '{"characters":360,"kept":2,"dropped":0,"cacheHit":false,"input":"paste"}'::jsonb,
  'approved',
  false,
  now(),
  '22222222-2222-4222-8222-222222222222'
);

insert into public.questions (id, quiz_id, position, type, prompt, options, answer, explanation, source_quote, topic_id, topic_label, difficulty)
values
  (
    '66666666-6666-4666-8666-666666666661',
    '88888888-8888-4888-8888-888888888881',
    1,
    'mcq',
    'Which word fills this gap? Plants take in water through their ____.',
    '["roots","table","monday","purple"]'::jsonb,
    'roots',
    'The page says this. Look at the highlighted line.',
    'Plants take in water through their roots.',
    'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
    'Water',
    'easy'
  ),
  (
    '66666666-6666-4666-8666-666666666662',
    '88888888-8888-4888-8888-888888888881',
    2,
    'true_false',
    'The water moves up the stem to the leaves.',
    '["True","False"]'::jsonb,
    'True',
    'The page says this. Look at the highlighted line.',
    'The water moves up the stem to the leaves.',
    'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
    'Water',
    'easy'
  );

insert into public.attempts (id, quiz_id, student_id, started_at, finished_at, score, minutes)
values (
  '99999999-9999-4999-8999-999999999991',
  '88888888-8888-4888-8888-888888888881',
  '44444444-4444-4444-8444-444444444441',
  now() - interval '1 hour',
  now() - interval '50 minutes',
  40,
  10
);

insert into public.responses (attempt_id, question_id, answer, correct, flagged, answered_at)
select
  '99999999-9999-4999-8999-999999999991',
  '66666666-6666-4666-8666-666666666661',
  case when n <= 4 then 'roots' else 'table' end,
  n <= 4,
  false,
  now() - (n || ' minutes')::interval
from generate_series(1, 10) as n;

insert into public.topic_mastery (student_id, topic_id, accuracy, answer_count, last_seen)
values (
  '44444444-4444-4444-8444-444444444441',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
  0.4,
  10,
  now()
);

insert into public.review_cards (student_id, question_id, box, next_review_at, correct_streak, retired, flagged)
values (
  '44444444-4444-4444-8444-444444444441',
  '66666666-6666-4666-8666-666666666661',
  1,
  now() - interval '1 day',
  0,
  false,
  false
);

insert into public.weekly_goals (student_id, mentor_id, week_start, target)
values (
  '44444444-4444-4444-8444-444444444441',
  '22222222-2222-4222-8222-222222222222',
  date_trunc('week', now())::date,
  3
);

insert into public.mentor_notes (mentor_id, student_id, note)
values (
  '22222222-2222-4222-8222-222222222222',
  '44444444-4444-4444-8444-444444444441',
  'Ask Dev to point at the sentence about roots and say it in their own words.'
);

insert into public.assessments (student_id, chapter, kind, score, minutes, taken_at) values
  ('44444444-4444-4444-8444-444444444441', 'Plant water', 'pre', 40, 15, now() - interval '14 days'),
  ('44444444-4444-4444-8444-444444444441', 'Plant water', 'post', 80, 12, now() - interval '1 day'),
  ('44444444-4444-4444-8444-444444444441', 'Plant water', 'generated', 40, 10, now() - interval '50 minutes'),
  ('44444444-4444-4444-8444-444444444442', 'Fractions', 'pre', 50, 18, now() - interval '10 days'),
  ('44444444-4444-4444-8444-444444444442', 'Fractions', 'post', 70, 16, now() - interval '2 days'),
  ('44444444-4444-4444-8444-444444444442', 'Fractions', 'worksheet', 60, 25, now() - interval '3 days');

drop function public._seed_user(uuid, text, text);
