-- TutorBridge: Classes, help requests and Live Classes.
-- Adds to the simple schema. The first migration is not changed.
--
-- How people connect:
--   * A mentor makes a Class (subject, class level, weekly time, seats). Each Class has a join code.
--   * Students find mentors: they see open Classes of verified mentors and ask to join. The mentor approves.
--     A join code from the school teacher or the mentor lets a student in straight away.
--   * Mentors find students: a student posts "I need help with <subject>". Verified mentors see the subject
--     and class level only (no name, no id) and can invite. The student accepts or says no.
--   * Nobody can send a private message, phone number or email to anyone.
-- Where they teach: a Live Class inside the app. Only approved members of that Class can join.
-- When the mentor ends it, a "verified live class" session with real minutes and attendance is saved.

-- 1. Mentors: college name, and a verified badge when the login email is from a listed college domain.
alter table public.mentors add column college text check (college is null or char_length(college) between 2 and 100);

-- College email domains that make a mentor "verified". Matches the domain or any sub-domain,
-- so 'ac.in' covers 'rvce.ac.in'. Edit with SQL (service role); the browser cannot read or change it.
create table public.college_domains (
  domain text primary key check (domain ~ '^[a-z0-9.-]+\.[a-z]{2,}$' or domain ~ '^[a-z]{2,}(\.[a-z]{2,})?$')
);
insert into public.college_domains (domain) values ('ac.in'), ('edu.in'), ('edu');
alter table public.college_domains enable row level security;
revoke all on public.college_domains from anon, authenticated;

create function public.is_verified_mentor(target uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.mentors m
    join auth.users u on u.id = m.id
    where m.id = target
      and u.email_confirmed_at is not null
      and coalesce(u.raw_app_meta_data ->> 'role', '') <> 'student'
      and exists (
        select 1 from public.college_domains d
        where lower(split_part(u.email, '@', 2)) = d.domain
           or lower(split_part(u.email, '@', 2)) like '%.' || d.domain
      )
  )
$$;

create function public.is_mentor() returns boolean
language sql stable security definer
set search_path = ''
as $$ select not public.is_student() and exists (select 1 from public.mentors where id = auth.uid()) $$;

-- 2. Classes and their join codes (codes live in their own table so only the mentor can read them).
create table public.classes (
  id uuid primary key default gen_random_uuid(),
  mentor_id uuid not null references public.mentors (id) on delete cascade,
  subject text not null check (subject in ('English', 'Maths', 'Science', 'Social Science')),
  class_level smallint not null check (class_level between 6 and 10),
  weekly_slot text not null check (char_length(weekly_slot) between 3 and 40),
  max_students smallint not null default 8 check (max_students between 1 and 12),
  is_open boolean not null default true,
  created_at timestamptz not null default now()
);
create index classes_mentor_idx on public.classes (mentor_id);

create function public.new_join_code() returns text
language sql volatile
set search_path = ''
as $$
  -- 6 characters without look-alikes (no 0/O, 1/I/L).
  select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random() * 31)::int, 1), '')
  from generate_series(1, 6)
$$;

create table public.class_codes (
  class_id uuid primary key references public.classes (id) on delete cascade,
  code text not null unique default public.new_join_code() check (code ~ '^[A-Z2-9]{6}$')
);

create function public.make_class_code() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.class_codes (class_id) values (new.id);
  return new;
end $$;
create trigger classes_make_code after insert on public.classes for each row execute function public.make_class_code();

-- 3. Members. pending = student asked, invited = mentor invited, approved = in the class.
create table public.help_requests (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  subject text not null check (subject in ('English', 'Maths', 'Science', 'Social Science')),
  class_level smallint not null check (class_level between 6 and 10),
  status text not null default 'open' check (status in ('open', 'matched', 'closed')),
  created_at timestamptz not null default now()
);
create unique index help_requests_one_open on public.help_requests (student_id, subject) where status = 'open';

create table public.class_members (
  class_id uuid not null references public.classes (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  status text not null check (status in ('pending', 'invited', 'approved')),
  request_id uuid references public.help_requests (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (class_id, student_id)
);
create index class_members_student_idx on public.class_members (student_id);

create function public.is_class_mentor(target_class uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$ select exists (select 1 from public.classes c where c.id = target_class and c.mentor_id = auth.uid()) $$;

create function public.is_class_member(target_class uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$ select exists (select 1 from public.class_members m where m.class_id = target_class and m.student_id = auth.uid() and m.status = 'approved') $$;

create function public.seats_left(target_class uuid) returns integer
language sql stable security definer
set search_path = ''
as $$
  select c.max_students - (select count(*)::int from public.class_members m where m.class_id = c.id and m.status = 'approved')
  from public.classes c where c.id = target_class
$$;

-- A mentor now also counts approved members of their Classes as "their" students:
-- they can see those students' scores and log sessions for them. Pending or invited students stay hidden.
create or replace function public.is_my_student(target uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.students s where s.id = target and s.mentor_id = auth.uid())
      or exists (
        select 1 from public.class_members m join public.classes c on c.id = m.class_id
        where m.student_id = target and m.status = 'approved' and c.mentor_id = auth.uid()
      )
$$;
create policy students_select_class on public.students for select to authenticated using (public.is_my_student(id));

-- 4. Live rooms. The room id is the link: /live/<room id>.
create table public.live_rooms (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes (id) on delete cascade,
  mentor_id uuid not null references public.mentors (id) on delete cascade,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  session_id uuid references public.mentor_sessions (id) on delete set null
);
create unique index live_rooms_one_live on public.live_rooms (class_id) where ended_at is null;

create table public.live_attendance (
  room_id uuid not null references public.live_rooms (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (room_id, student_id)
);

-- 5. Sessions: live classes save themselves and are marked as verified.
alter table public.mentor_sessions add column source text not null default 'manual' check (source in ('manual', 'live'));
alter table public.mentor_sessions add column live_room_id uuid unique references public.live_rooms (id) on delete set null;

create table public.session_attendance (
  session_id uuid not null references public.mentor_sessions (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  minutes smallint not null check (minutes between 0 and 480),
  primary key (session_id, student_id)
);

-- Mentors cannot write or edit a "live" session by hand. Only end_live_class() makes them.
create policy sessions_manual_insert on public.mentor_sessions as restrictive for insert to authenticated
  with check (source = 'manual' and live_room_id is null);
create policy sessions_manual_update on public.mentor_sessions as restrictive for update to authenticated
  using (source = 'manual') with check (source = 'manual' and live_room_id is null);

-- 6. Row level security. Writes to members, rooms and attendance go through the functions below only.
alter table public.classes enable row level security;
alter table public.class_codes enable row level security;
alter table public.help_requests enable row level security;
alter table public.class_members enable row level security;
alter table public.live_rooms enable row level security;
alter table public.live_attendance enable row level security;
alter table public.session_attendance enable row level security;
revoke all on public.classes, public.class_codes, public.help_requests, public.class_members,
  public.live_rooms, public.live_attendance, public.session_attendance from anon;

create policy classes_mentor_all on public.classes for all to authenticated
  using (mentor_id = auth.uid())
  with check (mentor_id = auth.uid() and public.is_mentor());
create policy classes_member_select on public.classes for select to authenticated
  using (exists (select 1 from public.class_members m where m.class_id = classes.id and m.student_id = auth.uid()));

create policy class_codes_mentor_select on public.class_codes for select to authenticated
  using (public.is_class_mentor(class_id));

create policy members_select on public.class_members for select to authenticated
  using (student_id = auth.uid() or public.is_class_mentor(class_id));
create policy members_delete on public.class_members for delete to authenticated
  using (student_id = auth.uid() or public.is_class_mentor(class_id));

create policy requests_student_select on public.help_requests for select to authenticated
  using (student_id = auth.uid());
create policy requests_student_close on public.help_requests for update to authenticated
  using (student_id = auth.uid()) with check (student_id = auth.uid() and status = 'closed');

create policy rooms_select on public.live_rooms for select to authenticated
  using (mentor_id = auth.uid() or public.is_class_member(class_id));

create policy attendance_select on public.live_attendance for select to authenticated
  using (student_id = auth.uid() or exists (select 1 from public.live_rooms r where r.id = room_id and r.mentor_id = auth.uid()));

create policy session_attendance_select on public.session_attendance for select to authenticated
  using (student_id = auth.uid() or exists (select 1 from public.mentor_sessions s where s.id = session_id and s.mentor_id = auth.uid()));

-- 7. Functions the app calls. Each one checks who is calling.

-- Students: open Classes from verified mentors. Mentor first name and college only. No join codes.
create function public.list_open_classes()
returns table (id uuid, subject text, class_level smallint, weekly_slot text, mentor_first_name text, college text, seats_left integer, my_status text)
language sql stable security definer
set search_path = ''
as $$
  select c.id, c.subject, c.class_level, c.weekly_slot,
         split_part(m.name, ' ', 1), m.college, public.seats_left(c.id),
         (select cm.status from public.class_members cm where cm.class_id = c.id and cm.student_id = auth.uid())
  from public.classes c join public.mentors m on m.id = c.mentor_id
  where public.is_student() and c.is_open and public.is_verified_mentor(c.mentor_id)
  order by c.class_level, c.subject, c.created_at
$$;

-- Students: the Classes they are in, asked for, or were invited to.
create function public.my_classes()
returns table (id uuid, subject text, class_level smallint, weekly_slot text, mentor_first_name text, college text, verified boolean, my_status text, live_room_id uuid)
language sql stable security definer
set search_path = ''
as $$
  select c.id, c.subject, c.class_level, c.weekly_slot, split_part(m.name, ' ', 1), m.college,
         public.is_verified_mentor(c.mentor_id), cm.status,
         case when cm.status = 'approved' then (select r.id from public.live_rooms r where r.class_id = c.id and r.ended_at is null) end
  from public.class_members cm
  join public.classes c on c.id = cm.class_id
  join public.mentors m on m.id = c.mentor_id
  where cm.student_id = auth.uid()
  order by cm.created_at desc
$$;

create function public.ask_to_join(target_class uuid) returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  current_status text;
begin
  if not public.is_student() then raise exception 'Only students can ask to join.'; end if;
  if not exists (select 1 from public.classes c where c.id = target_class and c.is_open and public.is_verified_mentor(c.mentor_id)) then
    raise exception 'This class is not open.';
  end if;
  select status into current_status from public.class_members where class_id = target_class and student_id = auth.uid();
  if current_status is not null then return current_status; end if;
  insert into public.class_members (class_id, student_id, status) values (target_class, auth.uid(), 'pending');
  return 'pending';
end $$;

-- A join code is an invitation from the school or the mentor, so it lets the student in straight away.
create function public.join_class_with_code(join_code text) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  target uuid;
begin
  if not public.is_student() then raise exception 'Only students can join with a code.'; end if;
  select cc.class_id into target from public.class_codes cc join public.classes c on c.id = cc.class_id
   where cc.code = upper(trim(join_code)) and c.is_open;
  if target is null then raise exception 'That code did not work. Check it with your teacher.'; end if;
  if exists (select 1 from public.class_members where class_id = target and student_id = auth.uid() and status = 'approved') then
    return target;
  end if;
  if public.seats_left(target) <= 0 then raise exception 'This class is full.'; end if;
  insert into public.class_members (class_id, student_id, status) values (target, auth.uid(), 'approved')
  on conflict (class_id, student_id) do update set status = 'approved';
  return target;
end $$;

-- Mentors: names of students who asked to join one of their Classes (first name and class only).
create function public.join_requests(target_class uuid)
returns table (student_id uuid, display_name text, class_level smallint, asked_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select s.id, s.display_name, s.class_level, cm.created_at
  from public.class_members cm join public.students s on s.id = cm.student_id
  where cm.class_id = target_class and cm.status = 'pending' and public.is_class_mentor(target_class)
  order by cm.created_at
$$;

create function public.answer_join_request(target_class uuid, target_student uuid, approve boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.is_class_mentor(target_class) then raise exception 'Not your class.'; end if;
  if approve then
    if public.seats_left(target_class) <= 0 then raise exception 'This class is full.'; end if;
    update public.class_members set status = 'approved'
     where class_id = target_class and student_id = target_student and status = 'pending';
  else
    delete from public.class_members where class_id = target_class and student_id = target_student and status = 'pending';
  end if;
end $$;

-- Mentors: names of approved members of their own Class.
create function public.class_roster(target_class uuid)
returns table (student_id uuid, display_name text, class_level smallint)
language sql stable security definer
set search_path = ''
as $$
  select s.id, s.display_name, s.class_level
  from public.class_members cm join public.students s on s.id = cm.student_id
  where cm.class_id = target_class and cm.status = 'approved' and public.is_class_mentor(target_class)
  order by s.display_name
$$;

-- Students: post a help request. The class level comes from the student's own row.
create function public.post_help_request(wanted_subject text) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  level smallint;
  made uuid;
begin
  if not public.is_student() then raise exception 'Only students can ask for help.'; end if;
  select class_level into level from public.students where id = auth.uid();
  if level is null then raise exception 'Student not found.'; end if;
  select id into made from public.help_requests where student_id = auth.uid() and subject = wanted_subject and status = 'open';
  if made is not null then return made; end if;
  insert into public.help_requests (student_id, subject, class_level) values (auth.uid(), wanted_subject, level) returning id into made;
  return made;
end $$;

-- Verified mentors: open help requests. Subject and class only: no name, no student id.
create function public.open_help_requests()
returns table (id uuid, subject text, class_level smallint, created_at timestamptz, invited boolean)
language sql stable security definer
set search_path = ''
as $$
  select r.id, r.subject, r.class_level, r.created_at,
         exists (select 1 from public.class_members cm join public.classes c on c.id = cm.class_id
                 where cm.request_id = r.id and c.mentor_id = auth.uid())
  from public.help_requests r
  where r.status = 'open' and public.is_mentor() and public.is_verified_mentor(auth.uid())
  order by r.created_at
$$;

create function public.invite_to_class(target_class uuid, target_request uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  req public.help_requests;
  cls public.classes;
begin
  if not (public.is_mentor() and public.is_verified_mentor(auth.uid())) then raise exception 'Only verified mentors can invite.'; end if;
  select * into cls from public.classes where id = target_class and mentor_id = auth.uid();
  if cls.id is null then raise exception 'Not your class.'; end if;
  select * into req from public.help_requests where id = target_request and status = 'open';
  if req.id is null then raise exception 'This request is closed.'; end if;
  if req.subject <> cls.subject or req.class_level <> cls.class_level then
    raise exception 'Invite students to a class with the same subject and class.';
  end if;
  if public.seats_left(target_class) <= 0 then raise exception 'This class is full.'; end if;
  insert into public.class_members (class_id, student_id, status, request_id)
  values (target_class, req.student_id, 'invited', req.id)
  on conflict (class_id, student_id) do nothing;
end $$;

create function public.answer_invite(target_class uuid, accept boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  req uuid;
begin
  if not public.is_student() then raise exception 'Only students can answer invites.'; end if;
  select request_id into req from public.class_members where class_id = target_class and student_id = auth.uid() and status = 'invited';
  if not found then raise exception 'No invite found.'; end if;
  if accept then
    if public.seats_left(target_class) <= 0 then raise exception 'This class is full.'; end if;
    update public.class_members set status = 'approved' where class_id = target_class and student_id = auth.uid();
    update public.help_requests set status = 'matched' where id = req and student_id = auth.uid();
  else
    delete from public.class_members where class_id = target_class and student_id = auth.uid();
  end if;
end $$;

-- Live classes.
create function public.start_live_class(target_class uuid) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  room uuid;
begin
  if not (public.is_mentor() and public.is_class_mentor(target_class)) then raise exception 'Only this class''s mentor can start it.'; end if;
  select id into room from public.live_rooms where class_id = target_class and ended_at is null;
  if room is not null then return room; end if;
  insert into public.live_rooms (class_id, mentor_id) values (target_class, auth.uid()) returning id into room;
  return room;
end $$;

-- Students call this when they join and about once a minute while they stay. Members only.
create function public.mark_attendance(target_room uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.live_rooms r where r.id = target_room and r.ended_at is null and public.is_class_member(r.class_id)) then
    raise exception 'You are not in this live class.';
  end if;
  insert into public.live_attendance (room_id, student_id) values (target_room, auth.uid())
  on conflict (room_id, student_id) do update set last_seen_at = now();
end $$;

-- Ends the class and saves a verified session. Minutes run from the first student joining to the last
-- time a student was seen (plus one minute for the gap between check-ins), never longer than the room was open.
create function public.end_live_class(target_room uuid) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  room public.live_rooms;
  cls public.classes;
  first_join timestamptz;
  last_seen timestamptz;
  total integer;
  made uuid;
begin
  select * into room from public.live_rooms where id = target_room and mentor_id = auth.uid();
  if room.id is null then raise exception 'Only the mentor of this live class can end it.'; end if;
  if room.ended_at is not null then return room.session_id; end if;
  update public.live_rooms set ended_at = now() where id = room.id returning * into room;
  select min(joined_at), max(last_seen_at) into first_join, last_seen from public.live_attendance where room_id = room.id;
  if first_join is null then return null; end if; -- nobody came: no hours
  total := floor(extract(epoch from (least(room.ended_at, last_seen + interval '1 minute') - greatest(room.started_at, first_join))) / 60);
  total := least(total, 480);
  if total < 5 then return null; end if; -- too short to count
  select * into cls from public.classes where id = room.class_id;
  insert into public.mentor_sessions (mentor_id, student_id, session_date, minutes, topic, source, live_room_id)
  values (
    room.mentor_id,
    case when (select count(*) from public.live_attendance where room_id = room.id) = 1
         then (select student_id from public.live_attendance where room_id = room.id) end,
    (room.started_at at time zone 'Asia/Kolkata')::date,
    total,
    'Live class: ' || cls.subject || ', Class ' || cls.class_level,
    'live',
    room.id
  ) returning id into made;
  insert into public.session_attendance (session_id, student_id, minutes)
  select made, a.student_id,
         least(480, greatest(0, floor(extract(epoch from (least(room.ended_at, a.last_seen_at + interval '1 minute') - a.joined_at)) / 60)))::smallint
  from public.live_attendance a where a.room_id = room.id;
  update public.live_rooms set session_id = made where id = room.id;
  return made;
end $$;

-- Who may use the signalling channel "live:<room id>": the room's mentor and approved members, while it is live.
create function public.can_use_live_topic(topic text) returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare
  room uuid;
begin
  if topic !~ '^live:[0-9a-f-]{36}$' then return false; end if;
  room := substr(topic, 6)::uuid;
  return exists (
    select 1 from public.live_rooms r
    where r.id = room and r.ended_at is null and (r.mentor_id = auth.uid() or public.is_class_member(r.class_id))
  );
end $$;

-- Names shown on video tiles: first names of the mentor and approved members, for people in that live class only.
-- Names come from here, not from what a browser says about itself.
create function public.live_roster(target_room uuid)
returns table (user_id uuid, display_name text, is_mentor boolean)
language sql stable security definer
set search_path = ''
as $$
  select m.id, split_part(m.name, ' ', 1), true
  from public.live_rooms r join public.mentors m on m.id = r.mentor_id
  where r.id = target_room and public.can_use_live_topic('live:' || target_room::text)
  union all
  select s.id, s.display_name, false
  from public.live_rooms r
  join public.class_members cm on cm.class_id = r.class_id and cm.status = 'approved'
  join public.students s on s.id = cm.student_id
  where r.id = target_room and public.can_use_live_topic('live:' || target_room::text)
$$;

-- Supabase Realtime: private channels check these policies, so only class members can send or hear
-- the call set-up messages. Skipped when the realtime schema is not there (for example in tests).
do $$
begin
  if to_regclass('realtime.messages') is not null then
    execute $p$create policy live_topic_read on realtime.messages for select to authenticated
      using (public.can_use_live_topic(realtime.topic()))$p$;
    execute $p$create policy live_topic_write on realtime.messages for insert to authenticated
      with check (public.can_use_live_topic(realtime.topic()))$p$;
  end if;
end $$;

-- Functions are for signed-in users only.
revoke execute on function public.list_open_classes, public.my_classes, public.ask_to_join, public.join_class_with_code,
  public.join_requests, public.answer_join_request, public.class_roster, public.post_help_request, public.open_help_requests,
  public.invite_to_class, public.answer_invite, public.start_live_class, public.mark_attendance, public.end_live_class,
  public.can_use_live_topic, public.live_roster, public.is_verified_mentor, public.seats_left from anon, public;
grant execute on function public.list_open_classes, public.my_classes, public.ask_to_join, public.join_class_with_code,
  public.join_requests, public.answer_join_request, public.class_roster, public.post_help_request, public.open_help_requests,
  public.invite_to_class, public.answer_invite, public.start_live_class, public.mark_attendance, public.end_live_class,
  public.can_use_live_topic, public.live_roster, public.is_verified_mentor, public.seats_left to authenticated;
