-- TutorBridge schema. Row level security is on for every public table.
-- The service role is used only inside Edge Functions. It is not in the browser.

create extension if not exists pgcrypto with schema extensions;

create type public.user_role as enum ('student', 'mentor', 'guardian', 'admin');
create type public.account_status as enum ('pending_consent', 'active', 'deletion_requested');
create type public.question_type as enum ('mcq', 'true_false', 'fill_blank', 'short');
create type public.difficulty_level as enum ('easy', 'medium', 'hard');
create type public.assessment_kind as enum ('pre', 'post', 'worksheet', 'generated');
create type public.review_status as enum ('pending', 'approved');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role public.user_role not null,
  display_name text not null,
  username text unique,
  language text not null default 'en' check (language in ('en', 'kn')),
  class_level int check (class_level between 6 and 10),
  college_name text,
  verified boolean not null default false,
  status public.account_status not null default 'active',
  research_code text not null unique,
  created_at timestamptz not null default now(),
  constraint profiles_student_shape check (
    (role = 'student' and username is not null and class_level is not null)
    or (role <> 'student' and class_level is null)
  )
);

create table public.guardians_children (
  guardian_id uuid not null references public.profiles (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  primary key (guardian_id, student_id)
);

create table public.consents (
  id uuid primary key default gen_random_uuid(),
  guardian_id uuid not null references public.profiles (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  purpose text not null check (purpose in (
    'Create my child''s learning account',
    'Use text from my child''s textbook page to make quizzes',
    'Let the assigned mentor see progress'
  )),
  granted_at timestamptz,
  withdrawn_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.mentor_assignments (
  mentor_id uuid not null references public.profiles (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (mentor_id, student_id)
);

create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  name text not null unique
);

create table public.topics (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects (id) on delete cascade,
  name text not null,
  class_level int check (class_level between 6 and 10),
  curated boolean not null default true,
  unique (subject_id, name, class_level)
);

create table public.source_texts (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  text text not null,
  language text not null check (language in ('en', 'kn')),
  class_level int check (class_level between 6 and 10),
  subject_id uuid references public.subjects (id),
  image_deleted_at timestamptz,
  hash text not null,
  created_at timestamptz not null default now()
);

create table public.quizzes (
  id uuid primary key default gen_random_uuid(),
  source_text_id uuid not null references public.source_texts (id) on delete cascade,
  created_by uuid references public.profiles (id),
  settings jsonb not null default '{}'::jsonb,
  pipeline jsonb,
  review_status public.review_status not null default 'pending',
  assigned boolean not null default false,
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);

create table public.questions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes (id) on delete cascade,
  position int not null,
  type public.question_type not null,
  prompt text not null,
  options jsonb not null default '[]'::jsonb,
  answer text not null,
  explanation text not null,
  source_quote text not null,
  topic_id uuid references public.topics (id),
  topic_label text not null,
  difficulty public.difficulty_level not null,
  simpler_explanation text
);

create table public.attempts (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  score numeric,
  minutes int
);

create table public.responses (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.attempts (id) on delete cascade,
  question_id uuid not null references public.questions (id) on delete cascade,
  answer text,
  correct boolean,
  flagged boolean not null default false,
  answered_at timestamptz not null default now()
);

create table public.topic_mastery (
  student_id uuid not null references public.profiles (id) on delete cascade,
  topic_id uuid not null references public.topics (id) on delete cascade,
  accuracy numeric not null default 0,
  answer_count int not null default 0,
  last_seen timestamptz,
  primary key (student_id, topic_id)
);

create table public.review_cards (
  student_id uuid not null references public.profiles (id) on delete cascade,
  question_id uuid not null references public.questions (id) on delete cascade,
  box int not null default 1 check (box between 1 and 3),
  next_review_at timestamptz,
  correct_streak int not null default 0,
  retired boolean not null default false,
  flagged boolean not null default false,
  primary key (student_id, question_id)
);

create table public.mentor_notes (
  id uuid primary key default gen_random_uuid(),
  mentor_id uuid not null references public.profiles (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  note text not null,
  created_at timestamptz not null default now()
);

create table public.weekly_goals (
  student_id uuid not null references public.profiles (id) on delete cascade,
  mentor_id uuid not null references public.profiles (id) on delete cascade,
  week_start date not null,
  target int not null default 3 check (target between 1 and 7),
  primary key (student_id, week_start)
);

create table public.curiosity_questions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  question text not null,
  answer text,
  saved boolean not null default false,
  experiment jsonb,
  created_at timestamptz not null default now()
);

create table public.assessments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  chapter text not null,
  kind public.assessment_kind not null,
  score numeric not null,
  minutes int,
  taken_at timestamptz not null default now()
);

create table public.quiz_cache (
  cache_key text primary key,
  payload jsonb not null,
  created_at timestamptz not null default now()
);

create table public.generation_events (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  outcome text not null
);

create table public.safety_alerts (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('self_harm', 'report')),
  created_at timestamptz not null default now(),
  seen_at timestamptz
);

create table public.content_reports (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  question_id uuid references public.questions (id) on delete set null,
  curiosity_id uuid references public.curiosity_questions (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.login_guards (
  username text primary key,
  failed_count int not null default 0,
  locked_until timestamptz
);

create index guardians_children_student_idx on public.guardians_children (student_id);
create index consents_student_idx on public.consents (student_id);
create index consents_guardian_idx on public.consents (guardian_id);
create index mentor_assignments_student_idx on public.mentor_assignments (student_id);
create index topics_subject_idx on public.topics (subject_id);
create index source_texts_student_idx on public.source_texts (student_id);
create index source_texts_hash_idx on public.source_texts (hash);
create index quizzes_source_idx on public.quizzes (source_text_id);
create index quizzes_created_by_idx on public.quizzes (created_by);
create index questions_quiz_idx on public.questions (quiz_id);
create index questions_topic_idx on public.questions (topic_id);
create index attempts_quiz_idx on public.attempts (quiz_id);
create index attempts_student_idx on public.attempts (student_id);
create index responses_attempt_idx on public.responses (attempt_id);
create index responses_question_idx on public.responses (question_id);
create index review_cards_question_idx on public.review_cards (question_id);
create index mentor_notes_student_idx on public.mentor_notes (student_id);
create index weekly_goals_mentor_idx on public.weekly_goals (mentor_id);
create index curiosity_student_idx on public.curiosity_questions (student_id);
create index assessments_student_idx on public.assessments (student_id);
create index generation_events_student_idx on public.generation_events (student_id, created_at);
create index safety_alerts_student_idx on public.safety_alerts (student_id);
create index content_reports_student_idx on public.content_reports (student_id);

create or replace function public.is_service()
returns boolean
language sql
stable
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'
  ) = 'service_role'
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  )
$$;

create or replace function public.mentor_of(student uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.mentor_assignments a
    join public.profiles mentor on mentor.id = a.mentor_id
    where a.mentor_id = auth.uid()
      and a.student_id = student
      and a.active
      and mentor.verified
  )
$$;

create or replace function public.guardian_of(student uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.guardians_children g
    where g.guardian_id = auth.uid() and g.student_id = student
  )
$$;

create or replace function public.protect_profile()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('postgres', 'supabase_admin') or public.is_service() then
    return new;
  end if;
  if new.role is distinct from old.role
    or new.username is distinct from old.username
    or new.class_level is distinct from old.class_level
    or new.college_name is distinct from old.college_name
    or new.verified is distinct from old.verified
    or new.status is distinct from old.status
    or new.research_code is distinct from old.research_code
  then
    raise exception 'That profile field can only be changed by an admin action';
  end if;
  return new;
end;
$$;

create trigger profiles_protect
before update on public.profiles
for each row execute function public.protect_profile();

create or replace function public.question_quote_in_source()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  src text;
  quote text;
begin
  select s.text into src
  from public.quizzes q
  join public.source_texts s on s.id = q.source_text_id
  where q.id = new.quiz_id;
  quote := regexp_replace(btrim(new.source_quote), '\s+', ' ', 'g');
  src := regexp_replace(btrim(coalesce(src, '')), '\s+', ' ', 'g');
  if quote = '' or position(quote in src) = 0 then
    raise exception 'source_quote must appear in the page text';
  end if;
  return new;
end;
$$;

create trigger questions_quote
before insert or update on public.questions
for each row execute function public.question_quote_in_source();

alter table public.profiles enable row level security;
alter table public.guardians_children enable row level security;
alter table public.consents enable row level security;
alter table public.mentor_assignments enable row level security;
alter table public.subjects enable row level security;
alter table public.topics enable row level security;
alter table public.source_texts enable row level security;
alter table public.quizzes enable row level security;
alter table public.questions enable row level security;
alter table public.attempts enable row level security;
alter table public.responses enable row level security;
alter table public.topic_mastery enable row level security;
alter table public.review_cards enable row level security;
alter table public.mentor_notes enable row level security;
alter table public.weekly_goals enable row level security;
alter table public.curiosity_questions enable row level security;
alter table public.assessments enable row level security;
alter table public.quiz_cache enable row level security;
alter table public.generation_events enable row level security;
alter table public.safety_alerts enable row level security;
alter table public.content_reports enable row level security;
alter table public.login_guards enable row level security;

create policy profiles_select on public.profiles
for select to authenticated
using (
  id = auth.uid()
  or public.is_admin()
  or (role = 'student' and (public.mentor_of(id) or public.guardian_of(id)))
  or (
    role = 'mentor'
    and exists (
      select 1 from public.mentor_assignments a
      where a.mentor_id = profiles.id and a.student_id = auth.uid() and a.active
    )
  )
  or (
    role = 'guardian'
    and exists (
      select 1 from public.guardians_children g
      where g.guardian_id = profiles.id and g.student_id = auth.uid()
    )
  )
);

create policy profiles_update_self on public.profiles
for update to authenticated
using (id = auth.uid())
with check (id = auth.uid());

create policy guardians_select on public.guardians_children
for select to authenticated
using (
  guardian_id = auth.uid()
  or student_id = auth.uid()
  or public.is_admin()
  or public.mentor_of(student_id)
);

create policy consents_select on public.consents
for select to authenticated
using (
  guardian_id = auth.uid()
  or student_id = auth.uid()
  or public.is_admin()
  or public.mentor_of(student_id)
);

create policy assignments_select on public.mentor_assignments
for select to authenticated
using (
  mentor_id = auth.uid()
  or student_id = auth.uid()
  or public.is_admin()
  or public.guardian_of(student_id)
);

create policy subjects_read on public.subjects
for select to authenticated
using (true);

create policy topics_read on public.topics
for select to authenticated
using (true);

create policy sources_select on public.source_texts
for select to authenticated
using (
  student_id = auth.uid()
  or public.mentor_of(student_id)
  or public.guardian_of(student_id)
);

create policy quizzes_mentor_update on public.quizzes
for update to authenticated
using (
  exists (
    select 1 from public.source_texts s
    where s.id = quizzes.source_text_id and public.mentor_of(s.student_id)
  )
)
with check (
  exists (
    select 1 from public.source_texts s
    where s.id = quizzes.source_text_id and public.mentor_of(s.student_id)
  )
);

create policy quizzes_select on public.quizzes
for select to authenticated
using (
  exists (
    select 1 from public.source_texts s
    where s.id = quizzes.source_text_id
      and (
        s.student_id = auth.uid()
        or public.mentor_of(s.student_id)
        or public.guardian_of(s.student_id)
      )
  )
);

create policy questions_select on public.questions
for select to authenticated
using (
  exists (
    select 1
    from public.quizzes q
    join public.source_texts s on s.id = q.source_text_id
    where q.id = questions.quiz_id
      and (
        s.student_id = auth.uid()
        or public.mentor_of(s.student_id)
        or public.guardian_of(s.student_id)
      )
  )
);

create policy questions_mentor_update on public.questions
for update to authenticated
using (
  exists (
    select 1
    from public.quizzes q
    join public.source_texts s on s.id = q.source_text_id
    where q.id = questions.quiz_id
      and public.mentor_of(s.student_id)
  )
)
with check (
  exists (
    select 1
    from public.quizzes q
    join public.source_texts s on s.id = q.source_text_id
    where q.id = questions.quiz_id
      and public.mentor_of(s.student_id)
  )
);

create policy attempts_select on public.attempts
for select to authenticated
using (
  student_id = auth.uid()
  or public.mentor_of(student_id)
  or public.guardian_of(student_id)
);

create policy attempts_insert on public.attempts
for insert to authenticated
with check (student_id = auth.uid());

create policy attempts_update on public.attempts
for update to authenticated
using (student_id = auth.uid())
with check (student_id = auth.uid());

create policy responses_select on public.responses
for select to authenticated
using (
  exists (
    select 1 from public.attempts a
    where a.id = responses.attempt_id
      and (
        a.student_id = auth.uid()
        or public.mentor_of(a.student_id)
        or public.guardian_of(a.student_id)
      )
  )
);

create policy responses_insert on public.responses
for insert to authenticated
with check (
  exists (
    select 1 from public.attempts a
    where a.id = attempt_id and a.student_id = auth.uid()
  )
);

create policy mastery_select on public.topic_mastery
for select to authenticated
using (
  student_id = auth.uid()
  or public.mentor_of(student_id)
  or public.guardian_of(student_id)
);

create policy cards_select on public.review_cards
for select to authenticated
using (
  student_id = auth.uid()
  or public.mentor_of(student_id)
  or public.guardian_of(student_id)
);

create policy cards_write on public.review_cards
for all to authenticated
using (student_id = auth.uid())
with check (student_id = auth.uid());

create policy notes_select on public.mentor_notes
for select to authenticated
using (mentor_id = auth.uid() and public.mentor_of(student_id));

create policy notes_insert on public.mentor_notes
for insert to authenticated
with check (mentor_id = auth.uid() and public.mentor_of(student_id));

create policy goals_select on public.weekly_goals
for select to authenticated
using (
  student_id = auth.uid()
  or public.mentor_of(student_id)
  or public.guardian_of(student_id)
);

create policy goals_write on public.weekly_goals
for all to authenticated
using (mentor_id = auth.uid() and public.mentor_of(student_id))
with check (mentor_id = auth.uid() and public.mentor_of(student_id));

create policy curiosity_select on public.curiosity_questions
for select to authenticated
using (
  student_id = auth.uid()
  or public.mentor_of(student_id)
  or public.guardian_of(student_id)
);

create policy curiosity_insert on public.curiosity_questions
for insert to authenticated
with check (student_id = auth.uid());

create policy assessments_select on public.assessments
for select to authenticated
using (
  student_id = auth.uid()
  or public.mentor_of(student_id)
  or public.guardian_of(student_id)
);

create policy assessments_student_insert on public.assessments
for insert to authenticated
with check (student_id = auth.uid() and kind = 'generated');

create policy assessments_mentor_insert on public.assessments
for insert to authenticated
with check (
  public.mentor_of(student_id)
  and kind in ('pre', 'post', 'worksheet')
);

create policy alerts_select on public.safety_alerts
for select to authenticated
using (public.mentor_of(student_id));

create policy alerts_update on public.safety_alerts
for update to authenticated
using (public.mentor_of(student_id))
with check (public.mentor_of(student_id));

create policy reports_select on public.content_reports
for select to authenticated
using (student_id = auth.uid() or public.mentor_of(student_id));

create policy reports_insert on public.content_reports
for insert to authenticated
with check (student_id = auth.uid());

grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant select on all tables in schema public to anon;
grant usage, select on all sequences in schema public to authenticated, service_role;

-- Shared cache, rate-limit log, and PIN lockout are service-role only.
revoke all on public.quiz_cache from anon, authenticated;
revoke all on public.generation_events from anon, authenticated;
revoke all on public.login_guards from anon, authenticated;

revoke execute on function public.is_service() from public, anon, authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.mentor_of(uuid) to authenticated;
grant execute on function public.guardian_of(uuid) to authenticated;

insert into storage.buckets (id, name, public)
values ('page-images', 'page-images', false)
on conflict (id) do nothing;
