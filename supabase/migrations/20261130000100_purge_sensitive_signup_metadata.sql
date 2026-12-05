-- Phase 0 — purge sensitive sign-up data (audit 2026-11, §14.2).
--
-- The old onboarding stored gender, date of birth, "lifestyle" (incl.
-- "Non-spiritual" = religious belief, GDPR Art. 9), recreational interests,
-- experience and currency in auth.users.raw_user_meta_data (which is also
-- copied into every session JWT). The app no longer collects them.
--
-- DATA DELETION: when pushed to a cloud project this permanently removes the
-- `onboarding` object from every user's metadata. Languages are preserved by
-- copying them into crew_profiles first (only where the profile has none).

update public.crew_profiles cp
set languages = array(
  select jsonb_array_elements_text(u.raw_user_meta_data -> 'onboarding' -> 'languages')
)
from auth.users u
where u.id = cp.user_id
  and coalesce(array_length(cp.languages, 1), 0) = 0
  and jsonb_typeof(u.raw_user_meta_data -> 'onboarding' -> 'languages') = 'array';

update auth.users
set raw_user_meta_data = raw_user_meta_data - 'onboarding'
where raw_user_meta_data ? 'onboarding';
