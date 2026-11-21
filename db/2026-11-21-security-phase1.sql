-- Ridanza security, phase 1 (see README "Security"). Safe to run more than once.

-- 1. PRIVATE PROFILE DATA: emergency contact and medical notes leave `profiles` (readable by every co-rider, past and
--    present) for a table only the rider reads. Leaders, and everyone on the ride during that rider's SOS, get them
--    through sos_info().
create table if not exists public.profile_private (
  id uuid primary key references auth.users (id) on delete cascade,
  emergency_contact_name text, emergency_contact_phone text, medical_notes text,
  updated_at timestamptz not null default now());
alter table public.profile_private enable row level security;
revoke all on public.profile_private from anon, authenticated;
grant select, insert, update on public.profile_private to authenticated;
drop policy if exists "private: own" on public.profile_private;
create policy "private: own" on public.profile_private for all to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
insert into public.profile_private (id, emergency_contact_name, emergency_contact_phone, medical_notes)
  select id, emergency_contact_name, emergency_contact_phone, medical_notes from public.profiles
  where emergency_contact_name is not null or emergency_contact_phone is not null or medical_notes is not null
  on conflict (id) do nothing;
update public.profiles set emergency_contact_name = null, emergency_contact_phone = null, medical_notes = null
  where emergency_contact_name is not null or emergency_contact_phone is not null or medical_notes is not null;
-- an app that has not updated yet still writes these to `profiles`: they are moved across and never stored there
create or replace function public.divert_private() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.emergency_contact_name is not null or new.emergency_contact_phone is not null or new.medical_notes is not null then
    insert into public.profile_private (id, emergency_contact_name, emergency_contact_phone, medical_notes)
    values (new.id, new.emergency_contact_name, new.emergency_contact_phone, new.medical_notes)
    on conflict (id) do update set emergency_contact_name = excluded.emergency_contact_name, emergency_contact_phone = excluded.emergency_contact_phone,
      medical_notes = coalesce(excluded.medical_notes, public.profile_private.medical_notes), updated_at = now();
    new.emergency_contact_name := null; new.emergency_contact_phone := null; new.medical_notes := null;
  end if;
  return new;
end $$;
revoke execute on function public.divert_private() from public, anon, authenticated;
drop trigger if exists profiles_divert_private on public.profiles;
create trigger profiles_divert_private before insert or update on public.profiles for each row execute function public.divert_private();
-- who may see a rider's emergency details on a ride: the rider; the ride's host, sub-hosts and medic; and any member
-- of the ride for 3 hours after that rider sent an SOS on it
create or replace function public.sos_info(p_ride uuid, p_user uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_me uuid := auth.uid(); ok boolean;
begin
  if v_me is null then return null; end if;
  if not exists (select 1 from public.ride_members where ride_id = p_ride and user_id = v_me and status <> 'left') then return null; end if;
  if not exists (select 1 from public.ride_members where ride_id = p_ride and user_id = p_user) then return null; end if;
  ok := p_user = v_me
     or exists (select 1 from public.ride_members where ride_id = p_ride and user_id = v_me and role in ('host','subhost','medic'))
     or exists (select 1 from public.ride_events where ride_id = p_ride and user_id = p_user and type = 'sos' and created_at > now() - interval '3 hours');
  if not ok then return null; end if;
  return (select jsonb_build_object('emergency_contact_name', emergency_contact_name, 'emergency_contact_phone', emergency_contact_phone, 'medical_notes', medical_notes)
          from public.profile_private where id = p_user);
end $$;
revoke execute on function public.sos_info(uuid, uuid) from public, anon;
grant execute on function public.sos_info(uuid, uuid) to authenticated;

-- 2. PUBLIC RIDES: found only when signed in, never with their join codes; joined by id
drop policy if exists "rides: read public or member" on public.rides;
drop policy if exists "rides: read host or member" on public.rides;
create policy "rides: read host or member" on public.rides for select to authenticated using (host_id = (select auth.uid()) or public.is_ride_member(id));
drop function if exists public.rides_near(double precision, double precision, double precision);
create function public.rides_near(p_lat double precision, p_lng double precision, p_km double precision default 80)
returns table(id uuid, name text, status text, meeting_label text, meeting_lat double precision, meeting_lng double precision, checkin_at timestamptz, scheduled_at timestamptz, riders bigint, km double precision)
language sql stable security definer set search_path = public as $$
  select r.id, r.name, r.status, r.meeting_label, r.meeting_lat, r.meeting_lng, r.checkin_at, r.scheduled_at,
         (select count(*) from public.ride_members m where m.ride_id = r.id and m.role <> 'spectator' and coalesce(m.rsvp,'going') <> 'cancelled') as riders,
         6371 * 2 * asin(sqrt(power(sin(radians(r.meeting_lat - p_lat) / 2), 2) + cos(radians(p_lat)) * cos(radians(r.meeting_lat)) * power(sin(radians(r.meeting_lng - p_lng) / 2), 2))) as km
  from public.rides r
  where auth.uid() is not null and r.is_public and r.status in ('scheduled','live') and r.meeting_lat is not null
    and (r.scheduled_at is null or r.scheduled_at > now() - interval '6 hours')
    and 6371 * 2 * asin(sqrt(power(sin(radians(r.meeting_lat - p_lat) / 2), 2) + cos(radians(p_lat)) * cos(radians(r.meeting_lat)) * power(sin(radians(r.meeting_lng - p_lng) / 2), 2))) <= least(p_km, 400)
  order by km limit 50;
$$;
revoke execute on function public.rides_near(double precision, double precision, double precision) from public, anon;
grant execute on function public.rides_near(double precision, double precision, double precision) to authenticated;
create or replace function public.join_public(p_ride uuid) returns uuid language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Sign in to join rides'; end if;
  if not exists (select 1 from public.rides where id = p_ride and is_public and status in ('scheduled','live')) then raise exception 'This ride is not open to join'; end if;
  insert into public.ride_members (ride_id, user_id, role) values (p_ride, v_uid, 'rider')
  on conflict (ride_id, user_id) do update set status = 'synced', left_at = null;
  return p_ride;
end $$;
revoke execute on function public.join_public(uuid) from public, anon;
grant execute on function public.join_public(uuid) to authenticated;

-- 3. LOCATIONS: readable only while the ride is on (and 2 hours after it ends), not by riders who left; deleted a day
--    after the ride; a rider can delete their own at any time
drop policy if exists "positions: members read" on public.positions;
create policy "positions: members read" on public.positions for select to authenticated using (
  exists (select 1 from public.ride_members m where m.ride_id = positions.ride_id and m.user_id = (select auth.uid()) and m.status <> 'left')
  and exists (select 1 from public.rides r where r.id = positions.ride_id and (r.status in ('scheduled','live') or r.ended_at > now() - interval '2 hours')));
drop policy if exists "history: members read" on public.position_history;
create policy "history: members read" on public.position_history for select to authenticated using (
  exists (select 1 from public.ride_members m where m.ride_id = position_history.ride_id and m.user_id = (select auth.uid()) and m.status <> 'left')
  and exists (select 1 from public.rides r where r.id = position_history.ride_id and (r.status in ('scheduled','live') or r.ended_at > now() - interval '2 hours')));
create or replace function public.purge_old_positions() returns integer language plpgsql security definer set search_path = public as $$
declare n integer := 0; k integer;
begin
  delete from public.positions p using public.rides r where r.id = p.ride_id and (r.status = 'cancelled' or (r.status = 'ended' and coalesce(r.ended_at, r.created_at) < now() - interval '24 hours'));
  get diagnostics n = row_count;
  delete from public.position_history p using public.rides r where r.id = p.ride_id and (r.status = 'cancelled' or (r.status = 'ended' and coalesce(r.ended_at, r.created_at) < now() - interval '24 hours'));
  get diagnostics k = row_count;
  return n + k;
end $$;
revoke execute on function public.purge_old_positions() from public, anon, authenticated;
select cron.unschedule('purge-positions') where exists (select 1 from cron.job where jobname = 'purge-positions');
select cron.schedule('purge-positions', '17 * * * *', 'select public.purge_old_positions()');
create or replace function public.forget_my_locations() returns integer language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); n integer := 0; k integer;
begin
  if v_uid is null then raise exception 'Sign in first'; end if;
  delete from public.positions p using public.rides r where r.id = p.ride_id and p.user_id = v_uid and r.status <> 'live';
  get diagnostics n = row_count;
  delete from public.position_history p using public.rides r where r.id = p.ride_id and p.user_id = v_uid and r.status <> 'live';
  get diagnostics k = row_count;
  return n + k;
end $$;
revoke execute on function public.forget_my_locations() from public, anon;
grant execute on function public.forget_my_locations() to authenticated;

-- 4. PERMISSIONS: the access rules are no longer the only layer. Signed-out visitors can touch no table at all; the
--    secrets and the join-attempt log are unreachable by any app user; nobody but the database owner can truncate
revoke all on all tables in schema public from anon;
revoke truncate, references, trigger on all tables in schema public from authenticated;
revoke all on public.app_secrets, public.join_attempts from authenticated;
revoke execute on function public.is_ride_host(uuid), public.is_ride_member(uuid) from public, anon;
grant execute on function public.is_ride_host(uuid), public.is_ride_member(uuid) to authenticated;
alter default privileges in schema public revoke all on tables from anon;

-- 2b. signed-out visitors: how many public rides are around, and what they are called. Nothing else: no place, time,
--     distance, host, code or id; the search point is coarsened to about 11 km so answers cannot be used to locate a ride
create or replace function public.rides_teaser(p_lat double precision, p_lng double precision, p_km double precision default 80)
returns table(name text, status text) language sql stable security definer set search_path = public as $$
  select r.name, r.status from public.rides r
  where r.is_public and r.status in ('scheduled','live') and r.meeting_lat is not null
    and (r.scheduled_at is null or r.scheduled_at > now() - interval '6 hours')
    and 6371 * 2 * asin(sqrt(power(sin(radians(r.meeting_lat - round(p_lat::numeric, 1)::double precision) / 2), 2) + cos(radians(round(p_lat::numeric, 1)::double precision)) * cos(radians(r.meeting_lat)) * power(sin(radians(r.meeting_lng - round(p_lng::numeric, 1)::double precision) / 2), 2))) <= least(greatest(p_km, 40), 160)
  order by r.status desc, r.scheduled_at nulls last limit 20;
$$;
revoke execute on function public.rides_teaser(double precision, double precision, double precision) from public;
grant execute on function public.rides_teaser(double precision, double precision, double precision) to anon, authenticated;
