create extension if not exists pgcrypto;

do $$ begin
  create type reservation_status as enum ('Pending','Approved','Rejected','Cancelled');
exception
  when duplicate_object then null;
end $$;

do $$ begin
  create type app_role as enum ('admin','member');
exception
  when duplicate_object then null;
end $$;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  email text,
  role app_role not null default 'member',
  created_at timestamptz not null default now()
);

create table if not exists public.reservations (
  id uuid primary key default gen_random_uuid(),
  reference_number text unique not null,
  full_name text not null,
  email text not null,
  contact_number text not null,
  address text not null,
  activity_type text not null,
  reservation_date date not null,
  start_time time not null,
  end_time time not null,
  participants integer not null check (participants > 0),
  purpose text not null,
  additional_notes text,
  status reservation_status not null default 'Pending',
  admin_remarks text,
  rejection_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint valid_reservation_time check (end_time > start_time)
);

create table if not exists public.facility_settings (
  id smallint primary key default 1 check (id = 1),
  facility_name text not null default 'Barangay Bentig Covered Court',
  opening_time time not null default '06:00',
  closing_time time not null default '21:00',
  reservation_duration_limit integer not null default 8 check (reservation_duration_limit > 0),
  pending_hold_duration integer not null default 24 check (pending_hold_duration > 0),
  updated_at timestamptz not null default now()
);

insert into public.facility_settings (id) values (1)
on conflict (id) do nothing;

create table if not exists public.unavailable_dates (
  id uuid primary key default gen_random_uuid(),
  unavailable_date date not null,
  start_time time not null,
  end_time time not null,
  reason text,
  created_at timestamptz not null default now(),
  constraint valid_unavailable_time check (end_time > start_time)
);

create index if not exists reservations_schedule_idx on public.reservations (reservation_date, start_time, end_time);
create index if not exists reservations_status_idx on public.reservations (status);
create index if not exists unavailable_dates_idx on public.unavailable_dates (unavailable_date);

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
  );
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email, role)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name',''), new.email, 'member')
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert or update on auth.users
for each row execute function public.handle_new_user();

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
drop trigger if exists reservations_updated on public.reservations;
create trigger reservations_updated before update on public.reservations
for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;
alter table public.reservations enable row level security;
alter table public.facility_settings enable row level security;
alter table public.unavailable_dates enable row level security;

drop policy if exists "Admins read profiles" on public.profiles;
create policy "Admins read profiles" on public.profiles for select using (public.is_admin());

drop policy if exists "Users read own profile" on public.profiles;
create policy "Users read own profile" on public.profiles for select using (auth.uid() = id);

drop policy if exists "Admins manage reservations" on public.reservations;
create policy "Admins manage reservations" on public.reservations for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admins manage settings" on public.facility_settings;
create policy "Admins manage settings" on public.facility_settings for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Public read settings" on public.facility_settings;
create policy "Public read settings" on public.facility_settings for select using (true);

drop policy if exists "Admins manage unavailable dates" on public.unavailable_dates;
create policy "Admins manage unavailable dates" on public.unavailable_dates for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Public read unavailable dates" on public.unavailable_dates;
create policy "Public read unavailable dates" on public.unavailable_dates for select using (true);

drop function if exists public.submit_public_reservation(text,text,text,text,text,date,time,time,integer,text,text);

create function public.submit_public_reservation(
  p_full_name text,
  p_email text,
  p_contact_number text,
  p_address text,
  p_activity_type text,
  p_reservation_date date,
  p_start_time time,
  p_end_time time,
  p_participants integer,
  p_purpose text,
  p_additional_notes text default null
)
returns table(reservation_id uuid, reservation_reference text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_settings public.facility_settings%rowtype;
  v_reference text;
  v_hold_hours integer;
begin
  if p_full_name is null or btrim(p_full_name) = '' then raise exception 'Full name is required'; end if;
  if p_email !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Valid email is required'; end if;
  if p_reservation_date < (now() at time zone 'Asia/Manila')::date then raise exception 'Past reservation dates are not allowed'; end if;
  if p_end_time <= p_start_time then raise exception 'End time must be later than start time'; end if;
  if p_participants < 1 then raise exception 'Participants must be at least 1'; end if;

  select * into v_settings from public.facility_settings where id = 1;
  if p_start_time < v_settings.opening_time or p_end_time > v_settings.closing_time then
    raise exception 'Reservation must be within operating hours (% to %)', v_settings.opening_time, v_settings.closing_time;
  end if;
  if extract(epoch from (p_end_time - p_start_time)) / 3600 > v_settings.reservation_duration_limit then
    raise exception 'Reservation duration exceeds the configured limit';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_reservation_date::text, 0));
  v_hold_hours := v_settings.pending_hold_duration;

  if exists (
    select 1 from public.reservations r
    where r.reservation_date = p_reservation_date
      and r.status in ('Approved')
      and p_start_time < r.end_time and p_end_time > r.start_time
  ) or exists (
    select 1 from public.reservations r
    where r.reservation_date = p_reservation_date
      and r.status = 'Pending'
      and r.created_at >= now() - make_interval(hours => v_hold_hours)
      and p_start_time < r.end_time and p_end_time > r.start_time
  ) or exists (
    select 1 from public.unavailable_dates u
    where u.unavailable_date = p_reservation_date
      and p_start_time < u.end_time and p_end_time > u.start_time
  ) then
    raise exception 'This time range is no longer available';
  end if;

  v_reference := 'BB' || to_char(p_reservation_date,'YYYYMMDD') || '-' || upper(replace(gen_random_uuid()::text,'-',''));
  return query
  insert into public.reservations as inserted (
    reference_number,full_name,email,contact_number,address,activity_type,
    reservation_date,start_time,end_time,participants,purpose,additional_notes,status
  ) values (
    v_reference,btrim(p_full_name),btrim(p_email),btrim(p_contact_number),btrim(p_address),
    p_activity_type,p_reservation_date,p_start_time,p_end_time,p_participants,btrim(p_purpose),
    nullif(btrim(coalesce(p_additional_notes,'')),''),'Pending'
  )
  returning inserted.id, inserted.reference_number;
end;
$$;

grant execute on function public.submit_public_reservation to anon, authenticated;

create or replace function public.get_public_availability(p_start_date date, p_end_date date)
returns table(reservation_date date, start_time time, end_time time, status text)
language sql
stable
security definer
set search_path = public
as $$
  select r.reservation_date,r.start_time,r.end_time,
    case when r.status='Approved' then 'Reserved' else 'Pending' end
  from public.reservations r
  where r.reservation_date between p_start_date and p_end_date
    and (
      r.status='Approved'
      or (r.status='Pending' and r.created_at >= now() - make_interval(hours => (
        select pending_hold_duration from public.facility_settings where id=1
      )))
    )
  union all
  select u.unavailable_date,u.start_time,u.end_time,'Unavailable'
  from public.unavailable_dates u
  where u.unavailable_date between p_start_date and p_end_date;
$$;

grant execute on function public.get_public_availability to anon, authenticated;

create or replace function public.approve_reservation(p_reservation_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare v public.reservations%rowtype;
begin
  if not public.is_admin() then raise exception 'Administrator access required'; end if;
  select * into v from public.reservations where id=p_reservation_id for update;
  if v.id is null then raise exception 'Reservation not found'; end if;
  if v.status <> 'Pending' then raise exception 'Only pending reservations can be approved'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v.reservation_date::text,0));
  if exists (
    select 1 from public.reservations r
    where r.reservation_date=v.reservation_date and r.id<>v.id and r.status='Approved'
      and v.start_time<r.end_time and v.end_time>r.start_time
  ) then raise exception 'Schedule conflict: another approved reservation occupies this time range'; end if;
  update public.reservations set status='Approved', admin_remarks=null, updated_at=now() where id=v.id;
end;
$$;

create or replace function public.reject_reservation(p_reservation_id uuid,p_reason text)
returns void language plpgsql security definer set search_path=public as $$
begin
  if not public.is_admin() then raise exception 'Administrator access required'; end if;
  if p_reason is null or btrim(p_reason)='' then raise exception 'A rejection reason is required'; end if;
  update public.reservations set status='Rejected',rejection_reason=btrim(p_reason),admin_remarks=btrim(p_reason),updated_at=now()
  where id=p_reservation_id and status='Pending';
  if not found then raise exception 'Only pending reservations can be rejected'; end if;
end;
$$;

create or replace function public.cancel_reservation(p_reservation_id uuid,p_reason text)
returns void language plpgsql security definer set search_path=public as $$
begin
  if not public.is_admin() then raise exception 'Administrator access required'; end if;
  update public.reservations set status='Cancelled',rejection_reason=nullif(btrim(coalesce(p_reason,'')),''),admin_remarks=nullif(btrim(coalesce(p_reason,'')),''),updated_at=now()
  where id=p_reservation_id and status='Approved';
  if not found then raise exception 'Only approved reservations can be cancelled'; end if;
end;
$$;

create or replace function public.update_facility_settings(
  p_facility_name text,p_opening_time time,p_closing_time time,p_reservation_duration_limit integer,p_pending_hold_duration integer
) returns void language plpgsql security definer set search_path=public as $$
begin
  if not public.is_admin() then raise exception 'Administrator access required'; end if;
  if p_closing_time <= p_opening_time then raise exception 'Closing time must be later than opening time'; end if;
  if p_reservation_duration_limit<1 or p_pending_hold_duration<1 then raise exception 'Duration values must be positive'; end if;
  insert into public.facility_settings(id,facility_name,opening_time,closing_time,reservation_duration_limit,pending_hold_duration)
  values(1,p_facility_name,p_opening_time,p_closing_time,p_reservation_duration_limit,p_pending_hold_duration)
  on conflict(id) do update set facility_name=excluded.facility_name,opening_time=excluded.opening_time,closing_time=excluded.closing_time,
    reservation_duration_limit=excluded.reservation_duration_limit,pending_hold_duration=excluded.pending_hold_duration,updated_at=now();
end;
$$;

create or replace function public.get_admin_dashboard()
returns table(total_reservations bigint,pending_requests bigint,approved_reservations bigint,rejected_reservations bigint,upcoming_reservations bigint)
language sql security definer set search_path=public as $$
select
 (select count(*) from public.reservations),
 (select count(*) from public.reservations where status='Pending'),
 (select count(*) from public.reservations where status='Approved'),
 (select count(*) from public.reservations where status='Rejected'),
 (select count(*) from public.reservations where status='Approved' and reservation_date >= (now() at time zone 'Asia/Manila')::date);
$$;

grant execute on function public.approve_reservation(uuid) to authenticated;
grant execute on function public.reject_reservation(uuid,text) to authenticated;
grant execute on function public.cancel_reservation(uuid,text) to authenticated;
grant execute on function public.update_facility_settings(text,time,time,integer,integer) to authenticated;
grant execute on function public.get_admin_dashboard to authenticated;

create or replace function public.update_approved_schedule(
  p_reservation_id uuid,p_reservation_date date,p_start_time time,p_end_time time
) returns void language plpgsql security definer set search_path=public as $$
declare v public.reservations%rowtype;
begin
  if not public.is_admin() then raise exception 'Administrator access required'; end if;
  select * into v from public.reservations where id=p_reservation_id for update;
  if v.id is null then raise exception 'Reservation not found'; end if;
  if v.status <> 'Approved' then raise exception 'Only approved reservation schedules can be changed'; end if;
  if p_end_time <= p_start_time then raise exception 'End time must be later than start time'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_reservation_date::text,0));
  if exists (
    select 1 from public.reservations r
    where r.reservation_date=p_reservation_date and r.id<>v.id and r.status='Approved'
      and p_start_time<r.end_time and p_end_time>r.start_time
  ) then raise exception 'Schedule conflict: another approved reservation occupies this time range'; end if;
  update public.reservations set reservation_date=p_reservation_date,start_time=p_start_time,end_time=p_end_time,
    admin_remarks='Schedule changed by administrator',updated_at=now() where id=v.id;
end;
$$;

create or replace function public.add_unavailable_period(
  p_unavailable_date date,p_start_time time,p_end_time time,p_reason text
) returns void language plpgsql security definer set search_path=public as $$
begin
  if not public.is_admin() then raise exception 'Administrator access required'; end if;
  if p_end_time <= p_start_time then raise exception 'End time must be later than start time'; end if;
  insert into public.unavailable_dates(unavailable_date,start_time,end_time,reason)
  values(p_unavailable_date,p_start_time,p_end_time,nullif(btrim(coalesce(p_reason,'')),''));
end;
$$;

grant execute on function public.update_approved_schedule(uuid,date,time,time) to authenticated;
grant execute on function public.add_unavailable_period(date,time,time,text) to authenticated;

create or replace function public.delete_unavailable_period(p_unavailable_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Administrator access required'; end if;
  delete from public.unavailable_dates where id=p_unavailable_id;
  if not found then raise exception 'Unavailable period not found'; end if;
end;
$$;

revoke all on function public.delete_unavailable_period(uuid) from public;
grant execute on function public.delete_unavailable_period(uuid) to authenticated;

drop function if exists public.lookup_reservation_status(text,text);

create or replace function public.lookup_reservation_status(p_reference_number text)
returns table(
  reservation_reference text,
  requester_name text,
  reservation_status text,
  reservation_date date,
  start_time time,
  end_time time,
  activity_type text
)
language sql
stable
security definer
set search_path = public
as $$
  select
    r.reference_number,
    case
      when upper(r.reference_number) ~ '^BB[0-9]{8}-[0-9A-F]{32}$' then r.full_name
      else null
    end,
    r.status::text,r.reservation_date,r.start_time,r.end_time,r.activity_type
  from public.reservations r
  where upper(btrim(r.reference_number)) = upper(btrim(p_reference_number))
  limit 1;
$$;

revoke all on function public.lookup_reservation_status(text) from public;
grant execute on function public.lookup_reservation_status(text) to anon,authenticated;

notify pgrst, 'reload schema';
