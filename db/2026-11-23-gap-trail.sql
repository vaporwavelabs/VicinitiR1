-- The path a rider covered while their phone had no signal, sent with the first position once the signal is back.
-- A short list of [lat, lng, seconds-since-epoch]. Same visibility and clean-up as the position row it rides on.
-- (applied 2026-11-23)
alter table public.positions add column if not exists trail jsonb;
alter table public.positions add constraint positions_trail_small check (trail is null or (jsonb_typeof(trail) = 'array' and jsonb_array_length(trail) <= 300 and pg_column_size(trail) < 24000)) not valid;
