-- Curiosity Kit readings and mentor session records.
-- Sensor inserts have no client policy. The ingest-reading Edge Function writes them.

create table public.sensor_devices (
  id uuid primary key default gen_random_uuid(),
  owner_student_id uuid not null references public.profiles (id) on delete cascade,
  mentor_id uuid references public.profiles (id) on delete set null,
  name text not null,
  key_hash text not null unique,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.sensor_readings (
  id uuid primary key default gen_random_uuid(),
  device_id uuid not null references public.sensor_devices (id) on delete cascade,
  taken_at timestamptz not null default now(),
  temperature_c numeric not null,
  humidity_pct numeric not null,
  light_pct numeric not null,
  soil_pct numeric not null
);

create index sensor_devices_student_idx on public.sensor_devices (owner_student_id);
create index sensor_devices_mentor_idx on public.sensor_devices (mentor_id);
create index sensor_readings_device_time_idx on public.sensor_readings (device_id, taken_at desc);

create table public.mentor_sessions (
  id uuid primary key default gen_random_uuid(),
  mentor_id uuid not null references public.profiles (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  started_at timestamptz not null default now(),
  minutes int not null check (minutes > 0 and minutes <= 240),
  topics text not null,
  confirmed_by_student boolean not null default false,
  confirmed_at timestamptz,
  guardian_confirmed boolean not null default false
);

create table public.certificates (
  id uuid primary key default gen_random_uuid(),
  mentor_id uuid not null references public.profiles (id) on delete cascade,
  mentor_name text not null,
  college_name text not null,
  code text not null unique,
  issued_at timestamptz not null default now(),
  period_start date not null,
  period_end date not null,
  total_hours numeric not null,
  total_sessions int not null,
  students_count int not null,
  signed_by text not null,
  revoked boolean not null default false,
  public_opt_in boolean not null default false
);

create index mentor_sessions_mentor_idx on public.mentor_sessions (mentor_id);
create index mentor_sessions_student_idx on public.mentor_sessions (student_id);
create index certificates_mentor_idx on public.certificates (mentor_id);

alter table public.sensor_devices enable row level security;
alter table public.sensor_readings enable row level security;
alter table public.mentor_sessions enable row level security;
alter table public.certificates enable row level security;

create policy devices_select on public.sensor_devices
for select to authenticated
using (owner_student_id = auth.uid() or public.mentor_of(owner_student_id));

create policy readings_select on public.sensor_readings
for select to authenticated
using (
  exists (
    select 1 from public.sensor_devices d
    where d.id = sensor_readings.device_id
      and (d.owner_student_id = auth.uid() or public.mentor_of(d.owner_student_id))
  )
);

create policy sessions_select on public.mentor_sessions
for select to authenticated
using (
  mentor_id = auth.uid()
  or student_id = auth.uid()
  or public.guardian_of(student_id)
);

create policy sessions_insert on public.mentor_sessions
for insert to authenticated
with check (mentor_id = auth.uid() and public.mentor_of(student_id));

create policy certificates_public on public.certificates
for select to anon
using (public_opt_in);

create policy certificates_select on public.certificates
for select to authenticated
using (public_opt_in or mentor_id = auth.uid() or public.is_admin());

create policy certificates_admin_update on public.certificates
for update to authenticated
using (public.is_admin())
with check (public.is_admin());

grant select on public.sensor_devices to authenticated;
grant select on public.sensor_readings to authenticated;
grant select, insert on public.mentor_sessions to authenticated;
grant select on public.certificates to anon, authenticated;
grant update on public.certificates to authenticated;
grant select, insert, update, delete on public.sensor_devices to service_role;
grant select, insert, update, delete on public.sensor_readings to service_role;
grant select, insert, update, delete on public.mentor_sessions to service_role;
grant select, insert, update, delete on public.certificates to service_role;

revoke insert, update, delete on public.sensor_devices from anon, authenticated;
revoke insert, update, delete on public.sensor_readings from anon, authenticated;
