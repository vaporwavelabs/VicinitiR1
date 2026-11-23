-- Calibration samples: how far the app's position estimate was from the truth, measured continuously on phones with
-- DIAGNOSTICS on by pretending the GPS had been lost some seconds ago and comparing the estimate with the real fix.
-- A sample holds no place, no rider and no ride: only how the estimate was made and how wrong it was.
-- (NOT YET APPLIED when this file was written: see README)
create table if not exists public.loc_calib (
  id bigint generated always as identity primary key,
  mode text not null check (mode in ('route','group','road','line','compass')),
  unsteady boolean not null default false,
  age_s smallint not null check (age_s between 1 and 300),
  err_m real not null check (err_m >= 0 and err_m < 100000),
  acc_m real not null check (acc_m > 0 and acc_m < 100000),
  speed real check (speed is null or (speed >= 0 and speed < 150)),
  hour timestamptz not null default date_trunc('hour', now())
);
create index if not exists loc_calib_mode on public.loc_calib (mode, unsteady);
alter table public.loc_calib enable row level security;
create policy "calib: signed-in riders add" on public.loc_calib for insert to authenticated with check (true);
grant insert on public.loc_calib to authenticated;

-- what every phone reads: for each way of estimating, how many samples, and how much bigger (or smaller) the
-- uncertainty circle should have been for the truth to be inside it 9 times in 10
create or replace function public.loc_calib_stats()
returns table (mode text, unsteady boolean, n integer, p90 real, median_err real)
language sql stable security definer set search_path = public as $$
  select c.mode, c.unsteady, count(*)::int,
         (percentile_cont(0.9) within group (order by c.err_m / greatest(c.acc_m, 1)))::real,
         (percentile_cont(0.5) within group (order by c.err_m))::real
  from public.loc_calib c
  where (select auth.uid()) is not null and c.hour > now() - interval '90 days'
  group by c.mode, c.unsteady
$$;
grant execute on function public.loc_calib_stats() to authenticated;
