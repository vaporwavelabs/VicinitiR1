-- R1 migration r1_05_ride_manager (2026-11-29)
-- THE RIDE MANAGER: a job on the server that looks after every ride under way, once a minute, whoever's phone is on.
--   1. positions.seen_at: when the SERVER last heard from a rider (a phone's own clock can be wrong).
--   2. rides.acting_lead: who stands in while the creator is quiet (null = the creator leads). One answer for every phone.
--      Quiet = not heard from for 2 minutes, or left. Order: co-leaders, the sweep, then the others as they joined.
--   3. A rider not heard from for 5 minutes, whose last position is over 300 m from every rider who IS being heard from,
--      is reported once to the creator, co-leaders and the sweep (event 'rider_silent', sent as a notification too).
--      Riders who went quiet together (a stop, the end of the ride) are not reported.
--   4. Abandoned rides are judged by seen_at.

alter table public.positions add column if not exists seen_at timestamptz not null default now();
create or replace function public.touch_position() returns trigger language plpgsql set search_path to 'public' as $$
begin new.seen_at := now(); return new; end $$;
revoke all on function public.touch_position() from public, anon, authenticated;
drop trigger if exists positions_seen on public.positions;
create trigger positions_seen before insert or update on public.positions for each row execute function public.touch_position();

alter table public.rides add column if not exists acting_lead uuid;

create table if not exists public.ride_watch (
  ride_id uuid not null references public.rides(id) on delete cascade,
  user_id uuid not null,
  silent_since timestamptz not null default now(),
  primary key (ride_id, user_id));
alter table public.ride_watch enable row level security;   -- the server's own notes: no rider reads or writes them
revoke all on table public.ride_watch from anon, authenticated;

alter table public.ride_events drop constraint ride_events_type_check;
alter table public.ride_events add constraint ride_events_type_check check (type = any (array['sos','sos_cleared','roll_call','roll_call_response','left_behind','rejoined','stop','resume','note','on_way','late','cancel','message','reminder','check_in','ride_updated','ride_ready','rider_ready','countdown','pit_stop','ride_end','rider_silent']));

-- riders may not write the manager's event themselves
alter policy "events: members write" on public.ride_events with check (
  (user_id = auth.uid()) and is_ride_member(ride_id) and type <> 'rider_silent'
  and ((type <> all (array['countdown','ride_ready','reminder','ride_updated','stop'])) or is_ride_host(ride_id)));

create or replace function public.ride_event_push() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare k text;
begin
  if new.type in ('sos','roll_call','stop','reminder','ride_updated','on_way','late','cancel','message','left_behind','check_in','rider_silent') then
    select value into k from public.app_secrets where key = 'push_key';
    if k is not null then
      perform net.http_post(url := 'https://ylcklrqefdgrvophdacx.supabase.co/functions/v1/push',
        body := jsonb_build_object('event_id', new.id),
        headers := jsonb_build_object('Content-Type','application/json','x-push-key',k));
    end if;
  end if;
  return new;
end $$;

create or replace function public.run_ride_manager() returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare r record; s record; pick uuid; base_quiet boolean; n_lead int := 0; n_silent int := 0; n_rides int := 0; ins int;
begin
  for r in select * from public.rides where status = 'live' loop
    n_rides := n_rides + 1;
    -- who leads
    base_quiet := coalesce(r.started_at, r.created_at) < now() - interval '2 minutes' and (
      exists (select 1 from public.ride_members m where m.ride_id = r.id and m.user_id = r.host_id and m.status = 'left')
      or not exists (select 1 from public.positions p where p.ride_id = r.id and p.user_id = r.host_id and p.seen_at > now() - interval '2 minutes' and not (p.lat = 0 and p.lng = 0)));
    pick := null;
    if base_quiet then
      select m.user_id into pick from public.ride_members m join public.positions p on p.ride_id = m.ride_id and p.user_id = m.user_id
      where m.ride_id = r.id and m.user_id <> r.host_id and m.status <> 'left' and m.role <> 'spectator'
        and p.seen_at > now() - interval '2 minutes' and not (p.lat = 0 and p.lng = 0)
      order by case when m.role = 'subhost' and m.subgroup_id is null and not exists (select 1 from public.subgroups g where g.ride_id = r.id and g.leader_id = m.user_id) then 1
                    when m.role = 'sweep' then 2 else 3 end, m.joined_at, m.user_id
      limit 1;
    end if;
    if pick is distinct from r.acting_lead then update public.rides set acting_lead = pick where id = r.id; n_lead := n_lead + 1; end if;
    -- riders heard from again are no longer watched
    delete from public.ride_watch w where w.ride_id = r.id and exists (select 1 from public.positions p where p.ride_id = w.ride_id and p.user_id = w.user_id and p.seen_at > now() - interval '2 minutes');
    -- silent riders, away from everyone who is being heard from
    if coalesce(r.started_at, r.created_at) < now() - interval '5 minutes' then
      for s in
        select m.user_id, p.lat, p.lng from public.ride_members m join public.positions p on p.ride_id = m.ride_id and p.user_id = m.user_id
        where m.ride_id = r.id and m.status <> 'left' and m.role <> 'spectator' and coalesce(m.rsvp, 'going') <> 'cancelled'
          and p.seen_at < now() - interval '5 minutes' and not (p.lat = 0 and p.lng = 0)
          and exists (select 1 from public.positions q join public.ride_members mq on mq.ride_id = q.ride_id and mq.user_id = q.user_id
                      where q.ride_id = r.id and q.user_id <> m.user_id and mq.status <> 'left' and q.seen_at > now() - interval '2 minutes' and not (q.lat = 0 and q.lng = 0))
          and not exists (select 1 from public.positions q join public.ride_members mq on mq.ride_id = q.ride_id and mq.user_id = q.user_id
                      where q.ride_id = r.id and q.user_id <> m.user_id and mq.status <> 'left' and q.seen_at > now() - interval '2 minutes' and not (q.lat = 0 and q.lng = 0)
                        and 6371000 * 2 * asin(sqrt(power(sin(radians(q.lat - p.lat) / 2), 2) + cos(radians(p.lat)) * cos(radians(q.lat)) * power(sin(radians(q.lng - p.lng) / 2), 2))) < 300)
      loop
        insert into public.ride_watch (ride_id, user_id) values (r.id, s.user_id) on conflict do nothing;
        get diagnostics ins = row_count;
        if ins > 0 then
          insert into public.ride_events (ride_id, user_id, type, payload, lat, lng) values (r.id, s.user_id, 'rider_silent', jsonb_build_object('minutes', 5), s.lat, s.lng);
          n_silent := n_silent + 1;
        end if;
      end loop;
    end if;
  end loop;
  delete from public.ride_watch w using public.rides x where x.id = w.ride_id and x.status <> 'live';   -- (not "r": that is the loop's own row; fixed in r1_05b)
  return jsonb_build_object('rides', n_rides, 'lead_changes', n_lead, 'silent_reports', n_silent);
end $$;
revoke all on function public.run_ride_manager() from public, anon, authenticated;

create or replace function public.end_abandoned_rides() returns integer
language plpgsql security definer set search_path to 'public' as $$
declare n integer;
begin
  update public.rides r set status = 'ended', ended_at = now()
  where r.status = 'live' and coalesce(r.started_at, r.created_at) < now() - interval '2 hours'
    and not exists (select 1 from public.positions p where p.ride_id = r.id and p.seen_at > now() - interval '2 hours');
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.end_abandoned_rides() from public, anon, authenticated;

select cron.schedule('ride-manager', '* * * * *', 'select public.run_ride_manager()');

-- the stand-in is the ride manager's to set: a rider's own update of the ride cannot change it
create or replace function public.guard_ride_update() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if auth.uid() is null then return new; end if;
  new.acting_lead := old.acting_lead;
  if auth.uid() = old.host_id then return new; end if;
  if new.host_id is distinct from old.host_id then raise exception 'Only the ride''s creator can hand the ride over'; end if;
  if new.code is distinct from old.code or new.spectator_code is distinct from old.spectator_code then raise exception 'Only the ride''s creator can change its codes'; end if;
  if new.status = 'cancelled' and old.status is distinct from 'cancelled' then raise exception 'Only the ride''s creator can cancel it'; end if;
  return new;
end $$;
-- The push Edge Function (version 2) knows 'rider_silent': to the creator, co-leaders, team leaders and the sweep.
