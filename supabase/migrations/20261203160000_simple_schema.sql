-- TutorBridge, simple version.
-- Four tables: mentors, students, quiz attempts and mentoring sessions.
-- Students have no email or phone. Photos are never stored: only scores and missed words.
-- This replaces the first prototype schema (no hosted database used it).

create table public.mentors (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  created_at timestamptz not null default now()
);

create table public.students (
  id uuid primary key references auth.users (id) on delete cascade,
  mentor_id uuid not null references public.mentors (id) on delete cascade,
  username text not null unique check (username ~ '^[a-z][a-z0-9]{2,15}$'),
  display_name text not null check (char_length(display_name) between 1 and 40),
  class_level smallint not null check (class_level between 6 and 10),
  created_at timestamptz not null default now()
);
create index students_mentor_idx on public.students (mentor_id);

create table public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  score smallint not null check (score >= 0),
  total smallint not null check (total between 1 and 20 and score <= total),
  missed_words text[] not null default '{}' check (cardinality(missed_words) <= 20),
  created_at timestamptz not null default now()
);
create index quiz_attempts_student_idx on public.quiz_attempts (student_id, created_at desc);

create table public.mentor_sessions (
  id uuid primary key default gen_random_uuid(),
  mentor_id uuid not null references public.mentors (id) on delete cascade,
  student_id uuid references public.students (id) on delete set null,
  session_date date not null check (session_date <= current_date + 1),
  minutes smallint not null check (minutes between 5 and 480),
  topic text not null check (char_length(topic) between 1 and 80),
  created_at timestamptz not null default now()
);
create index mentor_sessions_mentor_idx on public.mentor_sessions (mentor_id, session_date desc);

-- Failed PIN tries, used only by the student-login Edge Function (service role).
create table public.login_guards (
  username text primary key,
  failed_count integer not null default 0,
  locked_until timestamptz
);

-- Student accounts are made by the create-student Edge Function, which sets app_metadata.role.
-- app_metadata can only be set with the service role, so a user cannot make themselves a student or a mentor.
create function public.is_student() returns boolean
language sql stable
set search_path = ''
as $$ select coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'student' $$;

create function public.is_my_student(target uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$ select exists (select 1 from public.students s where s.id = target and s.mentor_id = auth.uid()) $$;

alter table public.mentors enable row level security;
alter table public.students enable row level security;
alter table public.quiz_attempts enable row level security;
alter table public.mentor_sessions enable row level security;
alter table public.login_guards enable row level security;

revoke all on public.login_guards from anon, authenticated;
revoke all on public.mentors, public.students, public.quiz_attempts, public.mentor_sessions from anon;

-- Mentors: see and edit only their own row. Students can never become mentors.
create policy mentors_select_own on public.mentors for select to authenticated using (id = auth.uid());
create policy mentors_insert_own on public.mentors for insert to authenticated
  with check (id = auth.uid() and not public.is_student());
create policy mentors_update_own on public.mentors for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- Students: a student sees their own row, a mentor sees their own students. Rows are made by the Edge Function only.
create policy students_select on public.students for select to authenticated
  using (id = auth.uid() or mentor_id = auth.uid());

-- Quiz attempts: a student adds and reads their own; their mentor can read them.
create policy attempts_select on public.quiz_attempts for select to authenticated
  using (student_id = auth.uid() or public.is_my_student(student_id));
create policy attempts_insert_own on public.quiz_attempts for insert to authenticated
  with check (student_id = auth.uid() and public.is_student());

-- Mentoring sessions: only the mentor who logged them, and only for their own students.
create policy sessions_all_own on public.mentor_sessions for all to authenticated
  using (mentor_id = auth.uid())
  with check (mentor_id = auth.uid() and not public.is_student() and (student_id is null or public.is_my_student(student_id)));
