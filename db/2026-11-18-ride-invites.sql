-- Viciniti: a new ride is announced to the riders who follow its host, and they answer GOING, MAYBE or CAN'T MAKE IT.
-- Needs db/2026-11-16-profile-card.sql (the follows table). Safe to run more than once.

-- 1. the host chooses whether followers hear about the ride (on unless switched off when creating it)
alter table public.rides add column if not exists tell_followers boolean not null default true;

-- 2. MAYBE joins the RSVP answers riders can give
alter table public.ride_members drop constraint if exists ride_members_rsvp_check;
alter table public.ride_members add constraint ride_members_rsvp_check
  check (rsvp = any (array['going','maybe','on_way','late','cancelled','checked_in']));

-- 3. one invite per follower per ride, with their answer (none yet = new)
create table if not exists public.ride_invites (
  ride_id     uuid not null references public.rides (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  host_id     uuid not null,
  answer      text check (answer in ('going','maybe','no')),
  created_at  timestamptz not null default now(),
  answered_at timestamptz,
  primary key (ride_id, user_id)
);
create index if not exists ride_invites_user on public.ride_invites (user_id, created_at desc);
alter table public.ride_invites enable row level security;
revoke all on public.ride_invites from anon, authenticated;
grant select on public.ride_invites to authenticated;
drop policy if exists "invites: read own" on public.ride_invites;
create policy "invites: read own" on public.ride_invites for select to authenticated using (user_id = (select auth.uid()));

-- 4. a new ride: every follower of its host gets an invite, and a push notification is sent (Edge Function "push")
create or replace function public.invite_followers() returns trigger
language plpgsql security definer set search_path = public as $$
declare k text;
begin
  if new.tell_followers and new.status in ('scheduled','live') then
    insert into public.ride_invites (ride_id, user_id, host_id)
    select new.id, f.follower, new.host_id from public.follows f where f.followee = new.host_id
    on conflict do nothing;
    if found then
      select value into k from public.app_secrets where key = 'push_key';
      if k is not null then
        perform net.http_post(url := 'https://xzehemmclhwfcisvrdkn.supabase.co/functions/v1/push',
          body := jsonb_build_object('invite_ride', new.id),
          headers := jsonb_build_object('Content-Type','application/json','x-push-key',k));
      end if;
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.invite_followers() from public, anon, authenticated;
drop trigger if exists rides_invite_followers on public.rides;
create trigger rides_invite_followers after insert on public.rides
  for each row execute function public.invite_followers();

-- 5. my invites to rides still coming up (newest first), with what the app needs to show them
create or replace function public.my_invites() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(s.card order by s.at desc), '[]'::jsonb) from (
    select i.created_at as at, jsonb_build_object(
      'ride_id', r.id, 'name', r.name, 'status', r.status, 'scheduled_at', r.scheduled_at, 'checkin_at', r.checkin_at,
      'meeting_label', r.meeting_label, 'meeting_lat', r.meeting_lat, 'meeting_lng', r.meeting_lng, 'notes', r.notes, 'tz', r.tz,
      'host_id', r.host_id, 'host_name', (select p.display_name from public.profiles p where p.id = r.host_id),
      'host_avatar', (select p.avatar from public.profiles p where p.id = r.host_id),
      'going', (select count(*) from public.ride_members m where m.ride_id = r.id and m.role <> 'spectator' and coalesce(m.rsvp, 'going') not in ('cancelled', 'maybe')),
      'maybe', (select count(*) from public.ride_members m where m.ride_id = r.id and m.rsvp = 'maybe'),
      'answer', i.answer, 'created_at', i.created_at) as card
    from public.ride_invites i join public.rides r on r.id = i.ride_id
    where i.user_id = auth.uid() and r.status in ('scheduled','live')
      and (r.scheduled_at is null or r.scheduled_at > now() - interval '6 hours')
    order by i.created_at desc limit 50) s
$$;
revoke execute on function public.my_invites() from public, anon;
grant  execute on function public.my_invites() to authenticated;

-- 6. answering: GOING or MAYBE puts you on the ride (with that RSVP); CAN'T MAKE IT takes you off it again
create or replace function public.answer_invite(p_ride uuid, p_answer text) returns text
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_status text;
begin
  if v_uid is null then raise exception 'Sign in first'; end if;
  if p_answer not in ('going','maybe','no') then raise exception 'Answer going, maybe or no'; end if;
  select status into v_status from public.rides where id = p_ride;
  if v_status is null or v_status not in ('scheduled','live') then raise exception 'This ride is over'; end if;
  update public.ride_invites set answer = p_answer, answered_at = now() where ride_id = p_ride and user_id = v_uid;
  if not found then raise exception 'You were not invited to this ride'; end if;
  if p_answer in ('going','maybe') then
    insert into public.ride_members (ride_id, user_id, role, rsvp) values (p_ride, v_uid, 'rider', p_answer)
    on conflict (ride_id, user_id) do update set rsvp = excluded.rsvp, status = 'synced', left_at = null where public.ride_members.role <> 'host';
  else
    update public.ride_members set rsvp = 'cancelled' where ride_id = p_ride and user_id = v_uid and role <> 'host';
  end if;
  return p_answer;
end $$;
revoke execute on function public.answer_invite(uuid, text) from public, anon;
grant  execute on function public.answer_invite(uuid, text) to authenticated;
