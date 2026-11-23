-- Diagnostics, navigation mode: a rider's own latest position, kept only while that rider has DIAGNOSTICS switched on
-- outside a group ride, so the app can compare what the phone says with what the server holds. One row per rider,
-- readable and writable by that rider alone (row level security); the app deletes it when diagnostics is switched off.
-- (applied 2026-11-23)
create table if not exists public.diag_positions (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  accuracy_m real,
  recorded_at timestamptz not null default now()
);
alter table public.diag_positions enable row level security;
create policy "diag: own row read" on public.diag_positions for select to authenticated using (user_id = (select auth.uid()));
create policy "diag: own row insert" on public.diag_positions for insert to authenticated with check (user_id = (select auth.uid()));
create policy "diag: own row update" on public.diag_positions for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "diag: own row delete" on public.diag_positions for delete to authenticated using (user_id = (select auth.uid()));
grant select, insert, update, delete on public.diag_positions to authenticated;
