-- R1 migration r1_07_riders_pick (2026-12-01)
-- RIDERS PICK: known motorcycle roads (twisty, scenic), drawn lime on the map, rated by riders who have ridden them.
--   road_picks    the roads. Geometry from OpenStreetMap (© OpenStreetMap contributors, ODbL), as the ways that make up
--                 the road (segs: [[[lng,lat],…],…]), with points every ~150 m along it (samples) for checking a ride.
--   pick_ridden   who has ridden which road (no place, no track: the pick, the rider, when, how much of it was covered)
--   pick_ratings  a rider's rating of a road: overall, scenery, twisties (1-5) and a short note. Only allowed with a
--                 pick_ridden row: you can only rate a road you have ridden.
--   check_ridden  the phone sends the track of a ride (its own GPS points with times); the server checks it is a
--                 plausible ride (times in order, no jumps faster than 70 m/s) and records every pick it covered for at
--                 least 70% of its length within 60 m. The track is not stored.
--   picks_near    the picks around a place, with their ratings, whether you have ridden each, and your own rating.

create table if not exists public.road_picks (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  region text,
  kinds text[] not null default '{}',
  about text,
  segs jsonb not null,
  samples jsonb not null default '[]',
  length_m integer,
  bbox double precision[] not null,
  source text not null default 'osm',
  created_at timestamptz not null default now());
alter table public.road_picks enable row level security;
create policy "picks: read" on public.road_picks for select to authenticated using (true);

create table if not exists public.pick_ridden (
  pick_id uuid not null references public.road_picks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  ridden_at timestamptz not null default now(),
  coverage real,
  primary key (pick_id, user_id));
alter table public.pick_ridden enable row level security;
create policy "ridden: read own" on public.pick_ridden for select to authenticated using (user_id = (select auth.uid()));

create table if not exists public.pick_ratings (
  pick_id uuid not null references public.road_picks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  stars smallint not null check (stars between 1 and 5),
  scenery smallint check (scenery between 1 and 5),
  twisties smallint check (twisties between 1 and 5),
  note text check (note is null or char_length(note) <= 280),
  updated_at timestamptz not null default now(),
  primary key (pick_id, user_id));
alter table public.pick_ratings enable row level security;
create policy "ratings: read" on public.pick_ratings for select to authenticated using (true);
create policy "ratings: rate a road you rode" on public.pick_ratings for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.pick_ridden r where r.pick_id = pick_ratings.pick_id and r.user_id = (select auth.uid())));
create policy "ratings: change your own" on public.pick_ratings for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.pick_ridden r where r.pick_id = pick_ratings.pick_id and r.user_id = (select auth.uid())));
create policy "ratings: remove your own" on public.pick_ratings for delete to authenticated using (user_id = (select auth.uid()));

-- metres between two points (equirectangular: plenty for 60 m checks)
create or replace function public.geo_m(lng1 double precision, lat1 double precision, lng2 double precision, lat2 double precision)
returns double precision language sql immutable as $$
  select 6371000 * sqrt(power(radians(lng2 - lng1) * cos(radians((lat1 + lat2) / 2)), 2) + power(radians(lat2 - lat1), 2));
$$;

-- points every `step` metres along every segment, and the total length
create or replace function public.pick_shape(p_segs jsonb, step double precision default 150, out samples jsonb, out length_m integer, out bbox double precision[])
language plpgsql immutable as $$
declare seg jsonb; i int; a jsonb; b jsonb; d double precision; carry double precision; f double precision; tot double precision := 0; pts jsonb := '[]';
  x0 double precision := 180; y0 double precision := 90; x1 double precision := -180; y1 double precision := -90;
begin
  for seg in select value from jsonb_array_elements(p_segs) loop
    carry := 0;
    if jsonb_array_length(seg) > 0 then pts := pts || jsonb_build_array(seg -> 0); end if;
    for i in 0 .. jsonb_array_length(seg) - 1 loop
      a := seg -> i; x0 := least(x0, (a->>0)::float8); x1 := greatest(x1, (a->>0)::float8); y0 := least(y0, (a->>1)::float8); y1 := greatest(y1, (a->>1)::float8);
      if i = jsonb_array_length(seg) - 1 then exit; end if;
      b := seg -> (i + 1); d := public.geo_m((a->>0)::float8, (a->>1)::float8, (b->>0)::float8, (b->>1)::float8); tot := tot + d;
      f := step - carry;
      while f <= d loop
        pts := pts || jsonb_build_array(jsonb_build_array(round(((a->>0)::float8 + ((b->>0)::float8 - (a->>0)::float8) * f / d)::numeric, 6), round(((a->>1)::float8 + ((b->>1)::float8 - (a->>1)::float8) * f / d)::numeric, 6)));
        f := f + step;
      end loop;
      carry := d - (f - step);
    end loop;
  end loop;
  samples := pts; length_m := round(tot); bbox := array[x0, y0, x1, y1];
end $$;

-- the phone's track of a ride: [[lng, lat, ms], …]
create or replace function public.check_ridden(p_track jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare uid uuid := auth.uid(); n int; bad int; x0 float8; y0 float8; x1 float8; y1 float8; r record; cov float8; out jsonb := '[]'; fresh boolean;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if jsonb_typeof(p_track) <> 'array' then raise exception 'A track is a list of points'; end if;
  n := jsonb_array_length(p_track);
  if n < 20 then return out; end if;
  if n > 6000 then raise exception 'Too many points (6000 at most)'; end if;
  create temp table if not exists _trk (i int, x float8, y float8, t float8) on commit drop; truncate _trk;
  insert into _trk select o - 1, (v->>0)::float8, (v->>1)::float8, (v->>2)::float8 from jsonb_array_elements(p_track) with ordinality as e(v, o);
  -- a plausible ride: times in order, no jump faster than 70 m/s (about 155 mph)
  select count(*) into bad from _trk a join _trk b on b.i = a.i + 1
    where a.t is null or b.t is null or b.t < a.t or public.geo_m(a.x, a.y, b.x, b.y) > 70 * greatest(1, (b.t - a.t) / 1000) + 30;
  if bad > n / 50 then raise exception 'That track does not look like a ride'; end if;
  select min(x) - 0.01, min(y) - 0.01, max(x) + 0.01, max(y) + 0.01 into x0, y0, x1, y1 from _trk;
  for r in select p.id, p.name, p.samples from public.road_picks p where p.bbox[1] <= x1 and p.bbox[3] >= x0 and p.bbox[2] <= y1 and p.bbox[4] >= y0 loop
    select avg(case when exists (select 1 from _trk t where abs(t.y - (s.v->>1)::float8) < 0.0006 and abs(t.x - (s.v->>0)::float8) < 0.0008
                                   and public.geo_m(t.x, t.y, (s.v->>0)::float8, (s.v->>1)::float8) <= 60) then 1 else 0 end)
      into cov from jsonb_array_elements(r.samples) as s(v);
    if cov >= 0.7 then
      insert into public.pick_ridden (pick_id, user_id, coverage) values (r.id, uid, cov)
        on conflict (pick_id, user_id) do update set ridden_at = now(), coverage = greatest(public.pick_ridden.coverage, excluded.coverage)
        returning (xmax = 0) into fresh;
      out := out || jsonb_build_array(jsonb_build_object('id', r.id, 'name', r.name, 'coverage', round(cov::numeric, 2), 'new', fresh));
    end if;
  end loop;
  return out;
end $$;
revoke all on function public.check_ridden(jsonb) from public, anon;
grant execute on function public.check_ridden(jsonb) to authenticated;

create or replace function public.picks_near(p_lat double precision, p_lng double precision, p_km double precision default 150) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  with near as (
    select p.*, (select min(public.geo_m(p_lng, p_lat, (s->>0)::float8, (s->>1)::float8)) from jsonb_array_elements(p.samples) s) as dist
    from public.road_picks p
    where p.bbox[1] <= p_lng + p_km / 80 and p.bbox[3] >= p_lng - p_km / 80 and p.bbox[2] <= p_lat + p_km / 111 and p.bbox[4] >= p_lat - p_km / 111)
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', n.id, 'name', n.name, 'region', n.region, 'kinds', n.kinds, 'about', n.about, 'segs', n.segs, 'length_m', n.length_m, 'source', n.source,
    'm', round(n.dist),
    'n', (select count(*) from public.pick_ratings r where r.pick_id = n.id),
    'stars', (select round(avg(stars)::numeric, 1) from public.pick_ratings r where r.pick_id = n.id),
    'scenery', (select round(avg(scenery)::numeric, 1) from public.pick_ratings r where r.pick_id = n.id),
    'twisties', (select round(avg(twisties)::numeric, 1) from public.pick_ratings r where r.pick_id = n.id),
    'notes', (select coalesce(jsonb_agg(jsonb_build_object('stars', q.stars, 'note', q.note, 'at', q.updated_at) order by q.updated_at desc), '[]') from (select * from public.pick_ratings r where r.pick_id = n.id and r.note is not null order by r.updated_at desc limit 3) q),
    'rode', exists (select 1 from public.pick_ridden d where d.pick_id = n.id and d.user_id = auth.uid()),
    'mine', (select jsonb_build_object('stars', r.stars, 'scenery', r.scenery, 'twisties', r.twisties, 'note', r.note) from public.pick_ratings r where r.pick_id = n.id and r.user_id = auth.uid())
  ) order by n.dist), '[]') from near n where n.dist <= p_km * 1000;
$$;
revoke all on function public.picks_near(double precision, double precision, double precision) from public, anon;
grant execute on function public.picks_near(double precision, double precision, double precision) to authenticated;

-- loading roads from OpenStreetMap (run by hand, as the database owner): ask Overpass, then build the pick from the answer
create table if not exists public.pick_seed (req bigint primary key, name text, region text, kinds text[], about text, done boolean default false, note text);
alter table public.pick_seed enable row level security;
revoke all on table public.pick_seed from anon, authenticated;
create or replace function public.pick_seed_ask(p_name text, p_region text, p_kinds text[], p_about text, p_query text, p_server text default 'https://overpass-api.de/api/interpreter')
returns bigint language plpgsql security definer set search_path to 'public' as $$
declare r bigint;
begin
  r := net.http_get(url := p_server, params := jsonb_build_object('data', '[out:json][timeout:60];' || p_query || 'out geom;'), timeout_milliseconds := 60000);
  insert into public.pick_seed (req, name, region, kinds, about) values (r, p_name, p_region, p_kinds, p_about);
  return r;
end $$;
create or replace function public.pick_seed_collect() returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare s record; body jsonb; segs jsonb; sh record; out jsonb := '[]';
begin
  for s in select q.*, h.status_code, h.content from public.pick_seed q join net._http_response h on h.id = q.req where not q.done loop
    if s.status_code is distinct from 200 then update public.pick_seed set done = true, note = 'http ' || coalesce(s.status_code::text, '?') where req = s.req; out := out || jsonb_build_array(s.name || ': http ' || coalesce(s.status_code::text, '?')); continue; end if;
    body := s.content::jsonb;
    select jsonb_agg(g) into segs from (select (select jsonb_agg(jsonb_build_array(round((p->>'lon')::numeric, 6), round((p->>'lat')::numeric, 6))) from jsonb_array_elements(e->'geometry') p) g
      from jsonb_array_elements(body->'elements') e where e->>'type' = 'way' and jsonb_array_length(coalesce(e->'geometry', '[]')) > 1) w;
    if segs is null then update public.pick_seed set done = true, note = 'no ways' where req = s.req; out := out || jsonb_build_array(s.name || ': no ways found'); continue; end if;
    select * into sh from public.pick_shape(segs);
    delete from public.road_picks where name = s.name and source = 'osm';
    insert into public.road_picks (name, region, kinds, about, segs, samples, length_m, bbox, source) values (s.name, s.region, s.kinds, s.about, segs, sh.samples, sh.length_m, sh.bbox, 'osm');
    update public.pick_seed set done = true, note = 'ok ' || sh.length_m || ' m' where req = s.req;
    out := out || jsonb_build_array(s.name || ': ' || jsonb_array_length(segs) || ' ways, ' || round(sh.length_m / 1609.344, 1) || ' mi');
  end loop;
  return out;
end $$;
revoke all on function public.pick_seed_ask(text, text, text[], text, text, text) from public, anon, authenticated;
revoke all on function public.pick_seed_collect() from public, anon, authenticated;
