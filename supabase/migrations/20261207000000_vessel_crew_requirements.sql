-- Vessel management, crew requirements, vacancies per position, and crew CVs.
--
-- 1. Vessels gain a maximum crew capacity (and sanity checks).
-- 2. vessel_crew_slots: per vessel, how many of each position are needed and
--    how many are already on board. Open positions = required - onboard.
--    Only the vessel's own organisation can see or change them.
-- 3. jobs.crew_slot_id links a vacancy to the requirement it fills. A job may
--    only point at its own organisation's vessel, and a slot of that vessel.
-- 4. crew-cvs: private storage for one PDF CV per crew member. Only the crew
--    member and employers they have applied to can open it.

-- ---------------------------------------------------------------------------
-- 1. Vessels
-- ---------------------------------------------------------------------------
alter table public.vessels
  add column if not exists max_crew integer;

-- NOT VALID: enforced for new and changed rows without failing on old data.
alter table public.vessels
  add constraint vessels_max_crew_range check (max_crew is null or max_crew between 1 and 500) not valid,
  add constraint vessels_length_range check (length_m is null or (length_m > 0 and length_m < 1000)) not valid,
  add constraint vessels_build_year_range check (build_year is null or build_year between 1850 and 2100) not valid,
  add constraint vessels_name_present check (length(btrim(name)) between 1 and 120) not valid;

-- ---------------------------------------------------------------------------
-- 2. Crew requirements per vessel
-- ---------------------------------------------------------------------------
create table if not exists public.vessel_crew_slots (
  id            uuid primary key default gen_random_uuid(),
  vessel_id     uuid not null references public.vessels (id) on delete cascade,
  -- Predefined positions use a code; anything else is 'other' + custom_title.
  position      text not null check (position in (
                  'captain', 'chief_officer', 'deckhand', 'stewardess', 'chief_stewardess',
                  'chef', 'chief_engineer', 'marine_engineer', 'electrician', 'other')),
  custom_title  text check (custom_title is null or length(btrim(custom_title)) between 1 and 60),
  required      integer not null check (required between 0 and 100),
  onboard       integer not null default 0 check (onboard between 0 and 100),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint vessel_crew_slots_custom_title check ((position = 'other') = (custom_title is not null))
);

create unique index if not exists vessel_crew_slots_unique_position
  on public.vessel_crew_slots (vessel_id, position, lower(btrim(coalesce(custom_title, ''))));
create index if not exists vessel_crew_slots_vessel on public.vessel_crew_slots (vessel_id);

drop trigger if exists t_vessel_crew_slots_updated on public.vessel_crew_slots;
create trigger t_vessel_crew_slots_updated before update on public.vessel_crew_slots
  for each row execute function public.set_updated_at();

alter table public.vessel_crew_slots enable row level security;

drop policy if exists vessel_crew_slots_member on public.vessel_crew_slots;
create policy vessel_crew_slots_member on public.vessel_crew_slots
  for all
  using (public.is_org_member((select v.owner_org_id from public.vessels v where v.id = vessel_id)))
  with check (public.is_org_member((select v.owner_org_id from public.vessels v where v.id = vessel_id)));

grant select, insert, update, delete on public.vessel_crew_slots to authenticated;
grant select, insert, update, delete on public.vessel_crew_slots to service_role;

-- The planned crew must fit the vessel: total required <= max_crew.
create or replace function public.check_vessel_crew_capacity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_vessel uuid;
  v_max    integer;
  v_total  integer;
begin
  if tg_table_name = 'vessels' then
    v_vessel := new.id;
  else
    v_vessel := new.vessel_id;
  end if;
  select max_crew into v_max from public.vessels where id = v_vessel;
  if v_max is null then
    return new;
  end if;
  select coalesce(sum(required), 0) into v_total from public.vessel_crew_slots where vessel_id = v_vessel;
  if v_total > v_max then
    raise exception 'crew requirements (%) exceed the vessel''s maximum crew (%)', v_total, v_max
      using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists t_vessel_crew_slots_capacity on public.vessel_crew_slots;
create constraint trigger t_vessel_crew_slots_capacity
  after insert or update of required, vessel_id on public.vessel_crew_slots
  deferrable initially deferred
  for each row execute function public.check_vessel_crew_capacity();

drop trigger if exists t_vessels_capacity on public.vessels;
create constraint trigger t_vessels_capacity
  after update of max_crew on public.vessels
  deferrable initially deferred
  for each row execute function public.check_vessel_crew_capacity();

-- ---------------------------------------------------------------------------
-- 3. Vacancies linked to a position on a vessel
-- ---------------------------------------------------------------------------
alter table public.jobs
  add column if not exists crew_slot_id uuid references public.vessel_crew_slots (id) on delete set null;
create index if not exists jobs_crew_slot on public.jobs (crew_slot_id);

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

drop trigger if exists t_jobs_check_vessel on public.jobs;
create trigger t_jobs_check_vessel
  before insert or update of vessel_id, crew_slot_id, owner_org_id on public.jobs
  for each row execute function public.check_job_vessel();

-- ---------------------------------------------------------------------------
-- 4. Crew CVs (private bucket, one PDF per crew member at <uid>/cv.pdf)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('crew-cvs', 'crew-cvs', false, 10485760, array['application/pdf'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- crew_profiles.cv_url holds the storage path, and can only be the owner's own.
alter table public.crew_profiles
  add constraint crew_profiles_cv_path check (cv_url is null or cv_url = user_id::text || '/cv.pdf') not valid;

-- True when the caller's organisation has received an application from this crew member.
create or replace function public.can_view_crew_cv(p_crew text)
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
    where a.crew_user_id::text = p_crew
      and public.is_org_member(j.owner_org_id)
  );
$$;
revoke execute on function public.can_view_crew_cv(text) from public, anon;
grant execute on function public.can_view_crew_cv(text) to authenticated;

drop policy if exists "cv read own or hiring employer" on storage.objects;
create policy "cv read own or hiring employer" on storage.objects
  for select using (
    bucket_id = 'crew-cvs'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.can_view_crew_cv((storage.foldername(name))[1])
    )
  );

drop policy if exists "cv insert own" on storage.objects;
create policy "cv insert own" on storage.objects
  for insert with check (
    bucket_id = 'crew-cvs' and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "cv update own" on storage.objects;
create policy "cv update own" on storage.objects
  for update using (
    bucket_id = 'crew-cvs' and (storage.foldername(name))[1] = auth.uid()::text
  ) with check (
    bucket_id = 'crew-cvs' and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "cv delete own" on storage.objects;
create policy "cv delete own" on storage.objects
  for delete using (
    bucket_id = 'crew-cvs' and (storage.foldername(name))[1] = auth.uid()::text
  );
