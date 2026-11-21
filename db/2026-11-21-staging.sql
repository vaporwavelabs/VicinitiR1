-- Viciniti: staging areas. The host outlines where riders park and gather (one for everyone, or one per team).
-- [{ id, name, color, team, ring: [[lng, lat], …] }], at most 12 areas. Safe to run more than once.
alter table public.rides add column if not exists staging jsonb not null default '[]'::jsonb;
alter table public.rides drop constraint if exists rides_staging_small;
alter table public.rides add constraint rides_staging_small check (jsonb_typeof(staging) = 'array' and pg_column_size(staging) < 60000);
