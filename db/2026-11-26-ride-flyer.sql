-- The host's custom ride flyer (js/flyer.js saves it here; api/invite.js shows it). It was missing, so every flyer save
-- failed with a 400 (seen in the logs 2026-11-26). (applied 2026-11-26)
alter table public.rides add column if not exists flyer jsonb;
alter table public.rides add constraint rides_flyer_small check (flyer is null or (jsonb_typeof(flyer) = 'object' and pg_column_size(flyer) < 8000)) not valid;
-- the flyer photos: a public bucket, each rider writes only in their own folder
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('flyers', 'flyers', true, 3145728, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
create policy "flyers: riders upload to own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'flyers' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "flyers: riders replace own" on storage.objects for update to authenticated
  using (bucket_id = 'flyers' and (storage.foldername(name))[1] = (select auth.uid())::text);
