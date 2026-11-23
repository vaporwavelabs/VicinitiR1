-- The positioning database: what riders' phones observed about GPS quality, by place, pooled for every rider.
-- A report is anonymous: no rider, no ride, no exact position; only a map square about 110 m across (latitude and
-- longitude rounded to 3 decimals), the kind of observation, and the hour. (applied 2026-11-23)
--   kind: ok (a good fix here) · weak (a fix worse than 40 m) · lost (GPS was lost here) · confirm (a rider confirmed the map had them right)
create table if not exists public.loc_reports (
  id bigint generated always as identity primary key,
  cell_lat numeric(6,3) not null check (cell_lat between -90 and 90),
  cell_lng numeric(7,3) not null check (cell_lng between -180 and 180),
  kind text not null check (kind in ('ok','weak','lost','confirm')),
  acc_m real check (acc_m is null or (acc_m >= 0 and acc_m < 100000)),
  off_m real check (off_m is null or (off_m >= 0 and off_m < 100000)),
  hour timestamptz not null default date_trunc('hour', now())
);
create index if not exists loc_reports_cell on public.loc_reports (cell_lat, cell_lng);
alter table public.loc_reports enable row level security;
create policy "loc: signed-in riders add" on public.loc_reports for insert to authenticated with check (true);
grant insert on public.loc_reports to authenticated;

create or replace function public.loc_cells(p_min_lat double precision, p_min_lng double precision, p_max_lat double precision, p_max_lng double precision)
returns table (lat numeric, lng numeric, n integer, ok integer, weak integer, lost integer, confirmed integer, acc real, off_m real)
language sql stable security definer set search_path = public as $$
  select r.cell_lat, r.cell_lng, count(*)::int,
         count(*) filter (where r.kind = 'ok')::int, count(*) filter (where r.kind = 'weak')::int,
         count(*) filter (where r.kind = 'lost')::int, count(*) filter (where r.kind = 'confirm')::int,
         avg(r.acc_m)::real, avg(r.off_m) filter (where r.kind = 'confirm')::real
  from public.loc_reports r
  where (select auth.uid()) is not null   -- signed-in riders only
    and p_max_lat - p_min_lat <= 0.3 and p_max_lng - p_min_lng <= 0.3
    and r.cell_lat between p_min_lat and p_max_lat and r.cell_lng between p_min_lng and p_max_lng
    and r.hour > now() - interval '180 days'
  group by r.cell_lat, r.cell_lng
  limit 4000
$$;
grant execute on function public.loc_cells(double precision, double precision, double precision, double precision) to authenticated;
