-- R1 migration r1_06_team_leader_stays_leader (2026-11-30)
-- A team leader is a 'subhost' WITH a team; a co-leader is a 'subhost' with NO team. So a team leader who lost their team
-- (the team deleted, which sets subgroup_id to null through the foreign key, or moved to "No group") became a co-leader,
-- able to end and edit the ride, without anyone choosing that. Now a team leader who loses their team becomes a rider.
-- Naming a co-leader stays a deliberate step by the ride's creator (the role list in GROUPS).
create or replace function public.guard_member_update() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare creator boolean;
begin
  if auth.uid() is null then return new; end if;
  if new.ride_id is distinct from old.ride_id or new.user_id is distinct from old.user_id then
    raise exception 'Not allowed';
  end if;
  -- a team leader who loses their team is a rider again (not a co-leader)
  if old.role = 'subhost' and new.role = 'subhost' and old.subgroup_id is not null and new.subgroup_id is null then
    new.role := 'rider';
  end if;
  if new.role is distinct from old.role and not public.is_ride_host(old.ride_id) then
    raise exception 'Only the host can change roles';
  end if;
  creator := public.is_ride_creator(old.ride_id);
  if not creator then
    if (new.role = 'host') is distinct from (old.role = 'host') then raise exception 'Only the ride''s creator can change the host'; end if;
    if (new.role = 'subhost' and new.subgroup_id is null) is distinct from (old.role = 'subhost' and old.subgroup_id is null) then
      raise exception 'Only the ride''s creator names co-leaders';
    end if;
  end if;
  return new;
end $$;
