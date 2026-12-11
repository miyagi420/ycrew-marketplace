-- Crew feedback (Dec 2026): crew want to know what kind of work a boat does
-- (day trips, weekly charters, a private owner cruising the Med), and smaller
-- charter boats hire a Skipper rather than a Captain.

-- 1. What the vessel is used for. One value per vessel; null = not stated.
alter table public.vessels
  add column if not exists operation text;

alter table public.vessels
  add constraint vessels_operation_check
  check (operation is null or operation in ('day_charter', 'term_charter', 'private', 'private_charter')) not valid;

comment on column public.vessels.operation is
  'Type of work: day_charter (day trips), term_charter (weekly charters), private (owner use only), private_charter (private and charter).';

-- 2. Skipper as a predefined position in crew plans.
alter table public.vessel_crew_slots drop constraint if exists vessel_crew_slots_position_check;
alter table public.vessel_crew_slots
  add constraint vessel_crew_slots_position_check check (position in (
    'captain', 'skipper', 'chief_officer', 'deckhand', 'stewardess', 'chief_stewardess',
    'chef', 'chief_engineer', 'marine_engineer', 'electrician', 'other'
  ));

-- 3. Required certificates on a job are picked from a list now; keep the list
--    bounded so a client cannot store an arbitrarily large array.
alter table public.jobs
  add constraint jobs_requires_cert_types_size
  check (cardinality(requires_cert_types) <= 25 and length(array_to_string(requires_cert_types, ',')) <= 1500) not valid;
