-- MY RIDES: a rider can delete a past (ended or cancelled) ride from their own list.
-- Nothing is destroyed: the ride and everyone else's history stay; only this rider's membership row is marked hidden.
alter table public.ride_members add column if not exists hidden_at timestamptz;
grant update (hidden_at) on public.ride_members to authenticated;
-- (the existing "members: update own" policy already limits the update to the rider's own row, or the host's)
