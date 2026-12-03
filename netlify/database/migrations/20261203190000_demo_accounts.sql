-- Demo accounts for the public TutorBridge demo (Netlify Database).
-- Only a first name and a class are stored for students, and a first name for mentors.
-- Everything belongs to a person row and is deleted with it, 7 days after the account was made.

create table demo_people (
  id text primary key,
  role text not null check (role in ('student', 'mentor')),
  first_name text not null check (char_length(first_name) between 2 and 20),
  class_level int check (class_level between 6 and 10),
  username text not null unique,
  pin_hash text not null,
  created_by text references demo_people (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index demo_people_expires on demo_people (expires_at);

create table demo_tokens (
  token_hash text primary key,
  person_id text not null references demo_people (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table demo_classes (
  id text primary key,
  mentor_id text not null references demo_people (id) on delete cascade,
  subject text not null check (subject in ('English', 'Maths', 'Science', 'Social Science')),
  class_level int not null check (class_level between 6 and 10),
  weekly_slot text not null check (char_length(weekly_slot) between 3 and 40),
  max_students int not null check (max_students between 1 and 12),
  code text not null unique,
  created_at timestamptz not null default now()
);

create table demo_requests (
  id text primary key,
  student_id text not null references demo_people (id) on delete cascade,
  subject text not null check (subject in ('English', 'Maths', 'Science', 'Social Science')),
  class_level int not null,
  status text not null default 'open' check (status in ('open', 'matched', 'closed')),
  created_at timestamptz not null default now()
);

create table demo_members (
  class_id text not null references demo_classes (id) on delete cascade,
  student_id text not null references demo_people (id) on delete cascade,
  status text not null check (status in ('pending', 'invited', 'approved')),
  request_id text references demo_requests (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (class_id, student_id)
);

create table demo_attempts (
  id text primary key,
  student_id text not null references demo_people (id) on delete cascade,
  title text not null,
  score int not null,
  total int not null,
  missed_words jsonb not null default '[]',
  created_at timestamptz not null default now()
);
create index demo_attempts_student on demo_attempts (student_id, created_at desc);

create table demo_rooms (
  id text primary key,
  class_id text not null references demo_classes (id) on delete cascade,
  started_at timestamptz not null default now(),
  ended_at timestamptz
);

-- Who was in a live class and when: the server's own record, used for the verified minutes.
create table demo_room_presence (
  room_id text not null references demo_rooms (id) on delete cascade,
  person_id text not null references demo_people (id) on delete cascade,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  primary key (room_id, person_id)
);

-- Short set-up messages for live classes (WebRTC signalling and the board). Deleted after a few minutes.
create table demo_signals (
  id bigserial primary key,
  room_id text not null references demo_rooms (id) on delete cascade,
  from_id text not null,
  body jsonb not null,
  created_at timestamptz not null default now()
);
create index demo_signals_room on demo_signals (room_id, id);

create table demo_sessions (
  id text primary key,
  mentor_id text not null references demo_people (id) on delete cascade,
  date date not null,
  minutes int not null check (minutes between 1 and 600),
  topic text not null,
  student_id text references demo_people (id) on delete set null,
  source text not null default 'manual' check (source in ('manual', 'live')),
  attendees jsonb not null default '[]',
  room_id text,
  created_at timestamptz not null default now()
);

-- Light rate limits: account creation and PIN tries, keyed by a hash of the IP address. Deleted after a day.
create table demo_rate (
  bucket text not null,
  at timestamptz not null default now()
);
create index demo_rate_bucket on demo_rate (bucket, at);

-- A random secret made on first use, mixed into IP hashes for rate limits.
create table demo_secret (
  id int primary key check (id = 1),
  salt text not null
);
