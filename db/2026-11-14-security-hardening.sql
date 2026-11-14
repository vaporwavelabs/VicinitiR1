-- Viciniti database hardening. NOT YET APPLIED (waiting for owner approval).
-- Safe for the current app: honest riders see no change.

-- 1. internal trigger / scheduler functions are not callable through the API
revoke execute on function public.add_host_member() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.ride_event_push() from public, anon, authenticated;
revoke execute on function public.run_ride_reminders() from public, anon, authenticated;

-- 2. only the host can send the events that control a ride for everyone
drop policy if exists "events: members write" on public.ride_events;
create policy "events: members write" on public.ride_events for insert
  with check (
    user_id = auth.uid() and public.is_ride_member(ride_id)
    and (type not in ('countdown','ride_ready','reminder','ride_updated','stop') or public.is_ride_host(ride_id))
  );

-- 3. a rider cannot promote themselves or move their membership row
create or replace function public.guard_member_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if new.ride_id is distinct from old.ride_id or new.user_id is distinct from old.user_id then
    raise exception 'Not allowed';
  end if;
  if new.role is distinct from old.role and not public.is_ride_host(old.ride_id) then
    raise exception 'Only the host can change roles';
  end if;
  return new;
end $$;
revoke execute on function public.guard_member_update() from public, anon, authenticated;
drop trigger if exists ride_members_guard on public.ride_members;
create trigger ride_members_guard before update on public.ride_members
  for each row execute function public.guard_member_update();

-- 4. a position can only be written into a ride you belong to
alter policy "positions: update own" on public.positions
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.is_ride_member(ride_id));

-- 5. joining needs an account, and wrong codes are rate limited (12 per 10 minutes)
create table if not exists public.join_attempts (
  user_id uuid not null,
  at timestamptz not null default now()
);
create index if not exists join_attempts_user_at on public.join_attempts (user_id, at);
alter table public.join_attempts enable row level security;
revoke all on public.join_attempts from anon, authenticated;

create or replace function public.join_ride(p_code text)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare v_ride public.rides%rowtype; v_role text; v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Sign in to join rides'; end if;
  if (select count(*) from public.join_attempts where user_id = v_uid and at > now() - interval '10 minutes') >= 12 then
    raise exception 'Too many tries. Wait a few minutes and try again.';
  end if;
  select * into v_ride from public.rides where code = upper(p_code) and status in ('scheduled','live');
  if found then v_role := 'rider';
  else
    select * into v_ride from public.rides where spectator_code = upper(p_code) and status in ('scheduled','live');
    if not found then
      -- recorded (not raised) so the count survives; the app shows "Ride not found" for an empty result
      insert into public.join_attempts (user_id) values (v_uid);
      delete from public.join_attempts where at < now() - interval '1 day';
      return null;
    end if;
    v_role := 'spectator';
  end if;
  insert into public.ride_members (ride_id, user_id, role)
  values (v_ride.id, v_uid, v_role)
  on conflict (ride_id, user_id) do update set status = 'synced', left_at = null;
  return v_ride.id;
end $function$;
revoke execute on function public.join_ride(text) from public, anon;
grant execute on function public.join_ride(text) to authenticated;
