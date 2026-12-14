-- Two privacy gaps.
--
-- 1. Any employer account could read every crew profile, certificate and
--    availability row. Now an employer reads them only for crew who applied to
--    one of their company's jobs (the rule CVs already follow). The employer
--    map of shared locations gets a name and position, nothing else.
-- 2. Deleting an employer account left its company, vessels and open jobs
--    behind with nobody to manage them. The last member leaving now removes
--    the company, and the existing cascades remove the rest.
--
-- This does not touch existing rows. Companies orphaned before this migration
-- stay until they are removed by hand.

-- ---------------------------------------------------------------------------
-- 1. Crew data: the crew member, and companies they applied to
-- ---------------------------------------------------------------------------
create or replace function public.can_view_crew(p_crew uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.applications a
    join public.jobs j on j.id = a.job_id
    join public.owner_org_members m on m.org_id = j.owner_org_id
    where a.crew_user_id = p_crew
      and m.user_id = auth.uid()
  );
$$;

revoke execute on function public.can_view_crew(uuid) from public, anon;
grant execute on function public.can_view_crew(uuid) to authenticated;

drop policy if exists crew_select on public.crew_profiles;
create policy crew_select on public.crew_profiles
  for select to authenticated
  using (user_id = (select auth.uid()) or public.can_view_crew(user_id));

drop policy if exists certs_select on public.certifications;
create policy certs_select on public.certifications
  for select to authenticated
  using (crew_user_id = (select auth.uid()) or public.can_view_crew(crew_user_id));

drop policy if exists avail_select on public.availability;
create policy avail_select on public.availability
  for select to authenticated
  using (crew_user_id = (select auth.uid()) or public.can_view_crew(crew_user_id));

-- Name and position for the employer map, only while the crew member shares
-- their location. Crew accounts get nothing back.
create or replace function public.shared_crew_cards(p_crew uuid[])
returns table (user_id uuid, name text, primary_role text)
language sql
stable
security definer
set search_path = public
as $$
  select p.user_id, p.name, p.primary_role
  from public.crew_profiles p
  join public.crew_locations l on l.crew_user_id = p.user_id
  where p.user_id = any (p_crew)
    and l.share_with_owners
    and public.is_owner_role();
$$;

revoke execute on function public.shared_crew_cards(uuid[]) from public, anon;
grant execute on function public.shared_crew_cards(uuid[]) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. A company without members is removed
-- ---------------------------------------------------------------------------
create or replace function public.remove_org_without_members()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Lock the company first, so two last members leaving at the same moment
  -- cannot each see the other and leave it orphaned.
  perform 1 from public.owner_orgs where id = old.org_id for update;
  if not exists (select 1 from public.owner_org_members where org_id = old.org_id) then
    delete from public.owner_orgs where id = old.org_id;
  end if;
  return null;
end;
$$;

revoke execute on function public.remove_org_without_members() from public, anon, authenticated;

drop trigger if exists t_org_members_cleanup on public.owner_org_members;
create trigger t_org_members_cleanup
  after delete on public.owner_org_members
  for each row execute function public.remove_org_without_members();
