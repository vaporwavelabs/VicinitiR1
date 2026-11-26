-- (applied 2026-11-26)
-- 1. Whether a rider's app is on screen: a phone that goes to the background (screen locked, another app) says so on the
--    way out, so the group sees "app closed / phone asleep" instead of a pin that silently goes grey.
alter table public.positions add column if not exists app_state text;
alter table public.positions add constraint positions_app_state_check check (app_state is null or app_state in ('active','background')) not valid;
-- 2. Problems the app ran into, reported by the phones (js/errors.js). Signed-in riders can add; nobody can read them
--    through the app (only the project owner, in the Supabase dashboard: Table editor › app_errors).
create table if not exists public.app_errors (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid default auth.uid(),
  kind text not null check (char_length(kind) <= 40),
  message text check (char_length(message) <= 300),
  detail text check (char_length(detail) <= 300),
  handled text check (char_length(handled) <= 80),
  n integer not null default 1 check (n between 1 and 10000),
  app text check (char_length(app) <= 20),
  device text check (char_length(device) <= 60),
  screen text check (char_length(screen) <= 20)
);
create index if not exists app_errors_at on public.app_errors (at desc);
alter table public.app_errors enable row level security;
create policy "errors: signed-in riders report" on public.app_errors for insert to authenticated with check (user_id = (select auth.uid()));
grant insert on public.app_errors to authenticated;
