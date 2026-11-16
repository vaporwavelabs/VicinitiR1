-- Viciniti profile card: username, bio, affiliation, social links, cover colour, the verified mark, distance logged, and following.
-- Safe to run more than once. The app works without it (the card shows, the new fields stay on the rider's own
-- account, and FOLLOW is hidden); running it turns the rest on.

-- 1. what a rider shows on their card
alter table public.profiles
  add column if not exists handle   text,
  add column if not exists bio      text,
  add column if not exists links    jsonb not null default '{}'::jsonb,
  add column if not exists cover    text,
  add column if not exists verified boolean not null default false,
  add column if not exists affiliation text,
  -- distance and rides logged in the app (the app writes them when a ride ends; shown on the card)
  add column if not exists meters  bigint  not null default 0,
  add column if not exists rides   integer not null default 0,
  add column if not exists led     integer not null default 0,
  add column if not exists longest bigint  not null default 0;

-- links hold usernames only (the app builds the web address), for these three sites and nothing else
create or replace function public.card_links_ok(l jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(l) = 'object' and not exists (
    select 1 from jsonb_each(l) e
    where e.key not in ('instagram', 'x', 'facebook')
       or jsonb_typeof(e.value) <> 'string'
       or (e.value #>> '{}') !~ '^[A-Za-z0-9._]{1,50}$')
$$;

alter table public.profiles drop constraint if exists profiles_handle_ok;
alter table public.profiles add  constraint profiles_handle_ok check (handle is null or handle ~ '^[a-z0-9_.]{3,20}$');
alter table public.profiles drop constraint if exists profiles_bio_ok;
alter table public.profiles add  constraint profiles_bio_ok    check (bio is null or char_length(bio) <= 160);
alter table public.profiles drop constraint if exists profiles_cover_ok;
alter table public.profiles add  constraint profiles_cover_ok  check (cover is null or cover ~ '^#[0-9a-f]{6}$');
alter table public.profiles drop constraint if exists profiles_links_ok;
alter table public.profiles add  constraint profiles_links_ok  check (public.card_links_ok(links));
alter table public.profiles drop constraint if exists profiles_affiliation_ok;
alter table public.profiles add  constraint profiles_affiliation_ok check (affiliation is null or char_length(affiliation) <= 60);
alter table public.profiles drop constraint if exists profiles_stats_ok;
alter table public.profiles add  constraint profiles_stats_ok check (meters between 0 and 100000000 and rides between 0 and 100000 and led between 0 and 100000 and longest between 0 and 10000000);
create unique index if not exists profiles_handle_key on public.profiles (handle);

-- a rider cannot give themself the verified mark (only the owner can, in the SQL editor:
--   update public.profiles set verified = true where handle = 'someone';)
create or replace function public.guard_profile_card() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    if tg_op = 'INSERT' then new.verified := false; else new.verified := old.verified; end if;
  end if;
  if new.handle is not null then new.handle := lower(new.handle); end if;
  return new;
end $$;
revoke execute on function public.guard_profile_card() from public, anon, authenticated;
drop trigger if exists profiles_card_guard on public.profiles;
create trigger profiles_card_guard before insert or update on public.profiles
  for each row execute function public.guard_profile_card();

-- 2. following. You can follow someone you have shared a ride with; you can always unfollow.
create or replace function public.shares_ride(p_other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.ride_members a join public.ride_members b on a.ride_id = b.ride_id
    where a.user_id = auth.uid() and b.user_id = p_other)
$$;
revoke execute on function public.shares_ride(uuid) from public, anon;
grant  execute on function public.shares_ride(uuid) to authenticated;

create table if not exists public.follows (
  follower   uuid not null references auth.users (id) on delete cascade,
  followee   uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower, followee),
  constraint follows_not_self check (follower <> followee)
);
create index if not exists follows_followee on public.follows (followee);
alter table public.follows enable row level security;
revoke all on public.follows from anon, authenticated;
grant select, insert, delete on public.follows to authenticated;

drop policy if exists "follows: read own" on public.follows;
create policy "follows: read own" on public.follows for select to authenticated
  using (follower = (select auth.uid()) or followee = (select auth.uid()));
drop policy if exists "follows: follow a co-rider" on public.follows;
create policy "follows: follow a co-rider" on public.follows for insert to authenticated
  with check (follower = (select auth.uid()) and public.shares_ride(followee));
drop policy if exists "follows: unfollow" on public.follows;
create policy "follows: unfollow" on public.follows for delete to authenticated
  using (follower = (select auth.uid()));

-- 3. one rider's card. Only what belongs on a card: never the emergency contact or the medical notes.
--    Shown to the rider themself, to riders who have shared a ride with them, and to riders joined by a follow.
create or replace function public.rider_card(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v jsonb;
begin
  if v_uid is null or p_id is null then return null; end if;
  if not (p_id = v_uid or public.shares_ride(p_id)
          or exists (select 1 from public.follows f where (f.follower = v_uid and f.followee = p_id) or (f.follower = p_id and f.followee = v_uid))) then
    return null;
  end if;
  select jsonb_build_object(
    'id', p.id, 'display_name', p.display_name, 'avatar', p.avatar, 'vehicle_class', p.vehicle_class,
    'handle', p.handle, 'bio', p.bio, 'links', p.links, 'cover', p.cover, 'verified', p.verified,
    'affiliation', p.affiliation, 'meters', p.meters, 'rides', p.rides, 'led', p.led, 'longest', p.longest,
    'followers', (select count(*) from public.follows f where f.followee = p.id),
    'following', (select count(*) from public.follows f where f.follower = p.id),
    'i_follow',   exists (select 1 from public.follows f where f.follower = v_uid and f.followee = p.id),
    'follows_me', exists (select 1 from public.follows f where f.follower = p.id and f.followee = v_uid),
    'can_follow', p.id <> v_uid and public.shares_ride(p.id))
  into v from public.profiles p where p.id = p_id;
  return v;
end $$;
revoke execute on function public.rider_card(uuid) from public, anon;
grant  execute on function public.rider_card(uuid) to authenticated;

-- 4. my own lists: who follows me, and who I follow (newest first)
create or replace function public.rider_follows(p_kind text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x.card order by x.at desc), '[]'::jsonb) from (
    select f.created_at as at, jsonb_build_object(
      'id', p.id, 'display_name', p.display_name, 'avatar', p.avatar, 'handle', p.handle, 'verified', p.verified,
      'i_follow', exists (select 1 from public.follows g where g.follower = auth.uid() and g.followee = p.id),
      'can_follow', public.shares_ride(p.id)) as card
    from public.follows f
    join public.profiles p on p.id = case when p_kind = 'followers' then f.follower else f.followee end
    where auth.uid() is not null
      and case when p_kind = 'followers' then f.followee = auth.uid() else f.follower = auth.uid() end
    order by f.created_at desc limit 200) x
$$;
revoke execute on function public.rider_follows(text) from public, anon;
grant  execute on function public.rider_follows(text) to authenticated;
