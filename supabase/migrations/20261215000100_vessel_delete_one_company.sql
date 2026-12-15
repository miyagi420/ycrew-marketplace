-- Blocker fixes (December 2026 audit).
--
-- 1. Deleting a vessel unlinks its jobs (jobs.vessel_id is set to null). A job
--    that filled a position in the vessel's crew plan was then rejected for
--    pointing at a position on "another" vessel, so the delete always failed.
--    A job that loses its vessel now simply drops its crew-plan position.
-- 2. One company per employer: create_owner_org returns the caller's existing
--    company instead of creating a second one, so a failed read in the app can
--    no longer split jobs and vessels across two companies.

-- ---------------------------------------------------------------------------
-- 1. A job that loses its vessel drops its crew-plan position
-- ---------------------------------------------------------------------------
create or replace function public.check_job_vessel()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org         uuid;
  v_slot_vessel uuid;
begin
  -- The job lost its vessel (e.g. the vessel was deleted): drop the position.
  if tg_op = 'UPDATE' and new.vessel_id is null and old.vessel_id is not null then
    new.crew_slot_id := null;
  end if;
  if new.vessel_id is not null
     and (tg_op = 'INSERT' or new.vessel_id is distinct from old.vessel_id
          or new.owner_org_id is distinct from old.owner_org_id) then
    select owner_org_id into v_org from public.vessels where id = new.vessel_id;
    if v_org is distinct from new.owner_org_id then
      raise exception 'vessel belongs to another organisation' using errcode = '42501';
    end if;
  end if;
  if new.crew_slot_id is not null
     and (tg_op = 'INSERT' or new.crew_slot_id is distinct from old.crew_slot_id
          or new.vessel_id is distinct from old.vessel_id) then
    select vessel_id into v_slot_vessel from public.vessel_crew_slots where id = new.crew_slot_id;
    if v_slot_vessel is null or v_slot_vessel is distinct from new.vessel_id then
      raise exception 'crew position must belong to the job''s vessel' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. One company per employer
-- ---------------------------------------------------------------------------
create or replace function public.create_owner_org(p_name text, p_type text default 'owner')
returns public.owner_orgs
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org public.owner_orgs;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if not public.is_owner_role() then
    raise exception 'only employer accounts can create an organisation' using errcode = '42501';
  end if;
  -- Two calls at once (e.g. two screens) must not both create a company.
  perform pg_advisory_xact_lock(hashtextextended('create_owner_org:' || auth.uid()::text, 0));
  select o.* into v_org
  from public.owner_orgs o
  join public.owner_org_members m on m.org_id = o.id
  where m.user_id = auth.uid()
  order by o.created_at
  limit 1;
  if found then
    return v_org;
  end if;
  insert into public.owner_orgs (name, type) values (p_name, p_type)
  returning * into v_org;
  insert into public.owner_org_members (org_id, user_id, role)
  values (v_org.id, auth.uid(), 'owner');
  return v_org;
end;
$$;

revoke execute on function public.create_owner_org(text, text) from public, anon;
grant execute on function public.create_owner_org(text, text) to authenticated;
