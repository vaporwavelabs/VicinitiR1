-- R1 migration r1_04_co_leaders_abandoned_rides (2026-11-29)
-- 1. CO-LEADERS. A member the ride's creator made 'subhost' who leads no team is a co-leader: they can do what the creator
--    can (start, end and edit the ride, the countdown, host-only events, teams, other members' rows), except:
--    change who the creator is, change the join codes, cancel the ride, or name / un-name co-leaders.
-- 2. ABANDONED RIDES. A ride under way with no position from anyone for 2 hours is ended (hourly job).

create or replace function public.is_ride_creator(r uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.rides where id = r and host_id = auth.uid());
$$;

create or replace function public.is_ride_host(r uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.rides where id = r and host_id = auth.uid())
      or exists (select 1 from public.ride_members m
                 where m.ride_id = r and m.user_id = auth.uid() and m.role = 'subhost' and m.status <> 'left' and m.subgroup_id is null
                   and not exists (select 1 from public.subgroups g where g.ride_id = r and g.leader_id = auth.uid()));
$$;
revoke all on function public.is_ride_creator(uuid) from public, anon;
grant execute on function public.is_ride_creator(uuid) to authenticated;

alter policy "rides: host update" on public.rides using (public.is_ride_host(id));

create or replace function public.guard_ride_update() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if auth.uid() is null or auth.uid() = old.host_id then return new; end if;   -- the server, or the creator
  if new.host_id is distinct from old.host_id then raise exception 'Only the ride''s creator can hand the ride over'; end if;
  if new.code is distinct from old.code or new.spectator_code is distinct from old.spectator_code then raise exception 'Only the ride''s creator can change its codes'; end if;
  if new.status = 'cancelled' and old.status is distinct from 'cancelled' then raise exception 'Only the ride''s creator can cancel it'; end if;
  return new;
end $$;
revoke all on function public.guard_ride_update() from public, anon, authenticated;
create trigger rides_guard before update on public.rides for each row execute function public.guard_ride_update();

create or replace function public.guard_member_update() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare creator boolean;
begin
  if auth.uid() is null then return new; end if;
  if new.ride_id is distinct from old.ride_id or new.user_id is distinct from old.user_id then
    raise exception 'Not allowed';
  end if;
  if new.role is distinct from old.role and not public.is_ride_host(old.ride_id) then
    raise exception 'Only the host can change roles';
  end if;
  -- naming or un-naming a co-leader (a 'subhost' with no team), and anything to do with the 'host' role, is the creator's alone
  creator := public.is_ride_creator(old.ride_id);
  if not creator then
    if (new.role = 'host') is distinct from (old.role = 'host') then raise exception 'Only the ride''s creator can change the host'; end if;
    if (new.role = 'subhost' and new.subgroup_id is null) is distinct from (old.role = 'subhost' and old.subgroup_id is null) then
      raise exception 'Only the ride''s creator names co-leaders';
    end if;
  end if;
  return new;
end $$;

create or replace function public.end_abandoned_rides() returns integer
language plpgsql security definer set search_path to 'public' as $$
declare n integer;
begin
  update public.rides r set status = 'ended', ended_at = now()
  where r.status = 'live' and coalesce(r.started_at, r.created_at) < now() - interval '2 hours'
    and not exists (select 1 from public.positions p where p.ride_id = r.id and p.recorded_at > now() - interval '2 hours');
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.end_abandoned_rides() from public, anon, authenticated;
select cron.schedule('end-abandoned-rides', '23 * * * *', 'select public.end_abandoned_rides()');
