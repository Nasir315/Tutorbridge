-- Proves row level security with pgTAP.
-- Run: supabase test db
-- The file creates its own users so it does not depend on seed.sql.

begin;

select plan(9);

select is(
  (
    select count(*)::int
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'r'
      and not c.relrowsecurity
  ),
  0,
  'every public table has row level security'
);

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, email_change, email_change_token_new, recovery_token
) values
  ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'a@students.tutorbridge.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'b@students.tutorbridge.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'm@mentors.tutorbridge.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'g@guardians.tutorbridge.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'admin-rls@admins.tutorbridge.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', '');

insert into public.profiles (id, role, display_name, username, language, class_level, verified, status, research_code) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'student', 'Student A', 'studenta', 'en', 8, false, 'active', 'RLS-A'),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'student', 'Student B', 'studentb', 'en', 8, false, 'active', 'RLS-B'),
  ('aaaaaaaa-0000-4000-8000-000000000003', 'mentor', 'Mentor', null, 'en', null, false, 'active', 'RLS-M'),
  ('aaaaaaaa-0000-4000-8000-000000000004', 'guardian', 'Guardian', null, 'en', null, false, 'active', 'RLS-G'),
  ('aaaaaaaa-0000-4000-8000-000000000005', 'admin', 'Admin RLS', null, 'en', null, true, 'active', 'RLS-ADMIN');

insert into public.mentor_assignments (mentor_id, student_id, active)
values ('aaaaaaaa-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000001', true);

insert into public.guardians_children (guardian_id, student_id)
values ('aaaaaaaa-0000-4000-8000-000000000004', 'aaaaaaaa-0000-4000-8000-000000000001');

insert into public.subjects (id, name) values ('aaaaaaaa-0000-4000-8000-000000000010', 'RLS Science');

insert into public.source_texts (id, student_id, text, language, class_level, subject_id, hash)
values (
  'aaaaaaaa-0000-4000-8000-000000000020',
  'aaaaaaaa-0000-4000-8000-000000000001',
  'Plants take in water through their roots and move it up the stem to the leaves for food.',
  'en',
  8,
  'aaaaaaaa-0000-4000-8000-000000000010',
  'rls-hash'
);

set local role anon;
select is_empty(
  $$select id::text from public.profiles$$,
  'an anonymous user sees no profiles'
);

reset role;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000002","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-000000000002', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;
select is_empty(
  $$select id::text from public.source_texts$$,
  'a student cannot read another student page'
);

reset role;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-000000000001', true);
set local role authenticated;
select results_eq(
  $$select id::text from public.source_texts$$,
  array['aaaaaaaa-0000-4000-8000-000000000020'],
  'a student can read their own page'
);

reset role;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000003","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-000000000003', true);
set local role authenticated;
select is_empty(
  $$select id::text from public.source_texts$$,
  'an unverified mentor cannot read an assigned student page'
);

reset role;
update public.profiles set verified = true where id = 'aaaaaaaa-0000-4000-8000-000000000003';
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000003","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-000000000003', true);
set local role authenticated;
select results_eq(
  $$select id::text from public.source_texts$$,
  array['aaaaaaaa-0000-4000-8000-000000000020'],
  'a verified mentor can read an assigned student page'
);

reset role;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000004","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-000000000004', true);
set local role authenticated;
select results_eq(
  $$select student_id::text from public.source_texts$$,
  array['aaaaaaaa-0000-4000-8000-000000000001'],
  'a guardian can read a linked child page'
);

reset role;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000005","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-000000000005', true);
set local role authenticated;
select is_empty(
  $$select id::text from public.source_texts$$,
  'an admin cannot read page text'
);
select ok(
  (select count(*) > 0 from public.profiles),
  'an admin can read profiles'
);

select * from finish();
rollback;
