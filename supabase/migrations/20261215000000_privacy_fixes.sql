-- Privacy fixes (December 2026 audit).
--
-- 1. Vessels are readable by their own company, and by anyone who can see a job
--    on that vessel (an open job, or one they applied to). The radio identity
--    (MMSI) and private notes are not readable through the API at all; the app
--    never shows them, and an MMSI is enough to follow a yacht on AIS.
-- 2. A vessel's map position follows that same vessel: crew see it only while
--    the vessel has an open job. (The old rule's subquery compared the jobs
--    table's own vessel_id, so any open job anywhere exposed every position.)
-- 3. ID documents: a verification can only point at a file in the user's own
--    folder, and uploaded files can no longer be overwritten. The file a
--    reviewer approved is the file that stays on record; a new document goes
--    under a new name and back to review. Older files can be deleted.
-- 4. Crew location sharing is off until the crew member turns it on.

-- ---------------------------------------------------------------------------
-- 1. Vessels
-- ---------------------------------------------------------------------------
drop policy if exists vessels_select on public.vessels;
create policy vessels_select on public.vessels
  for select
  to authenticated
  using (
    public.is_org_member(owner_org_id)
    -- jobs is itself under RLS: open jobs, own company's jobs, jobs applied to.
    or exists (select 1 from public.jobs j where j.vessel_id = vessels.id)
  );

-- Column-level read access. A new vessel column is NOT readable by app users
-- until it is added to this list.
revoke select on public.vessels from anon, authenticated;
grant select (
  id, owner_org_id, name, type, flag_state, length_m, build_year, homeport,
  max_crew, operation, created_at, updated_at
) on public.vessels to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Vessel positions
-- ---------------------------------------------------------------------------
drop policy if exists vessel_positions_select on public.vessel_positions;
create policy vessel_positions_select on public.vessel_positions
  for select
  to authenticated
  using (
    public.is_org_member(
      (select v.owner_org_id from public.vessels v where v.id = vessel_positions.vessel_id)
    )
    or exists (
      select 1 from public.jobs j
      where j.vessel_id = vessel_positions.vessel_id and j.status = 'OPEN'
    )
  );

-- ---------------------------------------------------------------------------
-- 3. ID documents
-- ---------------------------------------------------------------------------
alter table public.verifications
  drop constraint if exists verifications_doc_in_own_folder;

-- A request pointing outside the user's own folder can only have been made
-- through the API, never the app: withdraw it (and any approval it got).
update public.verifications
set doc_path = null,
    kyc_status = 'pending',
    kyc_provider = null,
    kyc_provider_id = null,
    last_reviewed_at = null,
    reviewed_by = null,
    notes = null
where doc_path is not null
  and not (doc_path ~ ('^' || user_id::text || '/[A-Za-z0-9._-]+$') and position('..' in doc_path) = 0);

alter table public.verifications
  add constraint verifications_doc_in_own_folder check (
    doc_path is null
    or (doc_path ~ ('^' || user_id::text || '/[A-Za-z0-9._-]+$') and position('..' in doc_path) = 0)
  );

-- No overwriting: without an update policy, an existing file cannot be replaced.
drop policy if exists "id docs update own" on storage.objects;

-- Users may delete their own older files, never the one on record.
drop policy if exists "id docs delete own old" on storage.objects;
create policy "id docs delete own old" on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'id-docs'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and not exists (
      select 1 from public.verifications v
      where v.user_id = (select auth.uid()) and v.doc_path = storage.objects.name
    )
  );

-- ---------------------------------------------------------------------------
-- 4. Crew location sharing is opt-in
-- ---------------------------------------------------------------------------
alter table public.crew_locations alter column share_with_owners set default false;
