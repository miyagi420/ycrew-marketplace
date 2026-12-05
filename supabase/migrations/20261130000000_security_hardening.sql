-- Phase 0 security hardening (audit 2026-11, findings S1–S8).
-- Additive and idempotent: no tables or user data are dropped.
-- Regression tests: tests/security/rls.security.test.mjs

-- ---------------------------------------------------------------------------
-- Helper: is the current request made by an end user (anon/authenticated JWT)?
-- Service-role calls (Edge Functions, seed) and direct SQL return false.
-- ---------------------------------------------------------------------------
create or replace function public.is_end_user()
returns boolean
language sql
stable
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
    ''
  ) in ('anon', 'authenticated');
$$;

-- ---------------------------------------------------------------------------
-- S1 — sign-up may only create CREW or OWNER accounts. Anything else
-- (ADMIN, AGENCY, garbage) silently becomes CREW. Admins are granted by
-- the service role only.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role role;
begin
  v_role := case upper(coalesce(new.raw_user_meta_data ->> 'role', ''))
              when 'OWNER' then 'OWNER'::role
              else 'CREW'::role
            end;

  insert into public.users (id, email, role)
  values (new.id, new.email, v_role)
  on conflict (id) do nothing;

  if v_role = 'CREW' then
    insert into public.crew_profiles (user_id, name)
    values (new.id, coalesce(new.raw_user_meta_data ->> 'name', ''))
    on conflict (user_id) do nothing;
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- S2 — role/status are server-managed. Nothing in the app updates
-- public.users, so end users lose UPDATE entirely.
-- ---------------------------------------------------------------------------
drop policy if exists users_update_own on public.users;
revoke update on public.users from anon, authenticated;

-- ---------------------------------------------------------------------------
-- S3 — certificate verification is set by the platform only. End-user writes
-- always store verified=false, so editing a verified certificate re-opens it
-- for review.
-- ---------------------------------------------------------------------------
create or replace function public.guard_certification_verification()
returns trigger
language plpgsql
as $$
begin
  if public.is_end_user() then
    new.verified := false;
  end if;
  return new;
end;
$$;

drop trigger if exists t_certs_guard_verified on public.certifications;
create trigger t_certs_guard_verified
  before insert or update on public.certifications
  for each row execute function public.guard_certification_verification();

-- ---------------------------------------------------------------------------
-- S4 — identity verification is decided by the platform only. End users can
-- (re)submit a document; any end-user write resets the request to 'pending'
-- and clears reviewer fields.
-- ---------------------------------------------------------------------------
create or replace function public.guard_verification_review()
returns trigger
language plpgsql
as $$
begin
  if public.is_end_user() then
    new.kyc_status := 'pending';
    new.kyc_provider := null;
    new.kyc_provider_id := null;
    new.last_reviewed_at := null;
    new.reviewed_by := null;
    new.notes := null;
  end if;
  return new;
end;
$$;

drop trigger if exists t_verif_guard_review on public.verifications;
create trigger t_verif_guard_review
  before insert or update on public.verifications
  for each row execute function public.guard_verification_review();

-- ---------------------------------------------------------------------------
-- S7 — application status is a server-enforced state machine.
--   * crew may only create APPLIED applications to OPEN jobs
--   * nobody updates applications directly
--   * transition_application() is the single write path:
--       applicant:   APPLIED|SHORTLISTED|INTERVIEW|OFFER -> WITHDRAWN
--       hiring org:  APPLIED->SHORTLISTED->INTERVIEW->OFFER->ACCEPTED,
--                    any open stage -> REJECTED
-- ---------------------------------------------------------------------------
drop policy if exists apps_insert_crew on public.applications;
create policy apps_insert_crew on public.applications
  for insert with check (
    crew_user_id = (select auth.uid())
    and status = 'APPLIED'
    and exists (select 1 from public.jobs j where j.id = job_id and j.status = 'OPEN')
  );

drop policy if exists apps_update on public.applications;
revoke update on public.applications from anon, authenticated;

create or replace function public.transition_application(
  p_application uuid,
  p_status application_status
)
returns public.applications
language plpgsql
security definer
set search_path = public
as $$
declare
  v_app     public.applications;
  v_org     uuid;
  v_from    text;
  v_to      text := p_status::text;
  v_allowed boolean := false;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  select * into v_app from public.applications where id = p_application for update;
  if not found then
    raise exception 'application not found' using errcode = 'P0002';
  end if;
  v_from := v_app.status::text;
  select owner_org_id into v_org from public.jobs where id = v_app.job_id;

  if v_app.crew_user_id = auth.uid() then
    v_allowed := v_to = 'WITHDRAWN'
      and v_from in ('APPLIED', 'SHORTLISTED', 'INTERVIEW', 'OFFER');
  elsif public.is_org_member(v_org) then
    v_allowed := (v_from, v_to) in (
        ('APPLIED', 'SHORTLISTED'),
        ('SHORTLISTED', 'INTERVIEW'),
        ('INTERVIEW', 'OFFER'),
        ('OFFER', 'ACCEPTED'))
      or (v_to = 'REJECTED' and v_from in ('APPLIED', 'SHORTLISTED', 'INTERVIEW', 'OFFER'));
  end if;

  if not v_allowed then
    raise exception 'transition % -> % not allowed', v_from, v_to using errcode = '42501';
  end if;

  update public.applications set status = p_status where id = p_application
  returning * into v_app;
  return v_app;
end;
$$;

revoke execute on function public.transition_application(uuid, application_status) from public, anon;
grant execute on function public.transition_application(uuid, application_status) to authenticated;

-- ---------------------------------------------------------------------------
-- S6 — messages only flow between an applicant and a member of the hiring
-- org of a job they applied to. thread_id must be the sender/receiver pair
-- key (same ordering as the app: byte-wise sort, joined by '_'). Receivers
-- may only set read_at.
-- ---------------------------------------------------------------------------
create or replace function public.can_message(p_other uuid)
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
    where (a.crew_user_id = auth.uid() and m.user_id = p_other)
       or (a.crew_user_id = p_other and m.user_id = auth.uid())
  );
$$;

revoke execute on function public.can_message(uuid) from public, anon;
grant execute on function public.can_message(uuid) to authenticated;

drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages
  for insert to authenticated with check (
    sender_id = (select auth.uid())
    and receiver_id <> sender_id
    and thread_id = least(sender_id::text collate "C", receiver_id::text collate "C")
                    || '_' ||
                    greatest(sender_id::text collate "C", receiver_id::text collate "C")
    and public.can_message(receiver_id)
  );

revoke update on public.messages from anon, authenticated;
grant update (read_at) on public.messages to authenticated;

-- ---------------------------------------------------------------------------
-- Only employer accounts may create an organisation.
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
  insert into public.owner_orgs (name, type) values (p_name, p_type)
  returning * into v_org;
  insert into public.owner_org_members (org_id, user_id, role)
  values (v_org.id, auth.uid(), 'owner');
  return v_org;
end;
$$;

revoke execute on function public.create_owner_org(text, text) from public, anon;
grant execute on function public.create_owner_org(text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- GDPR data minimisation enforced in the database, not only in the app:
-- shared crew and vessel positions are snapped to a 0.1° (~11 km) grid.
-- ---------------------------------------------------------------------------
create or replace function public.coarsen_position()
returns trigger
language plpgsql
as $$
begin
  new.lat := round(new.lat::numeric, 1)::double precision;
  new.lng := round(new.lng::numeric, 1)::double precision;
  return new;
end;
$$;

drop trigger if exists t_crew_locations_coarsen on public.crew_locations;
create trigger t_crew_locations_coarsen
  before insert or update of lat, lng on public.crew_locations
  for each row execute function public.coarsen_position();

drop trigger if exists t_vessel_positions_coarsen on public.vessel_positions;
create trigger t_vessel_positions_coarsen
  before insert or update of lat, lng on public.vessel_positions
  for each row execute function public.coarsen_position();

-- Coarsen anything stored before this rule existed.
update public.crew_locations
  set lat = round(lat::numeric, 1)::double precision, lng = round(lng::numeric, 1)::double precision;
update public.vessel_positions
  set lat = round(lat::numeric, 1)::double precision, lng = round(lng::numeric, 1)::double precision;
