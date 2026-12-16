-- Hardening from the security review.

-- 1. ID documents: the app already limits uploads to images or PDF up to
--    10 MB; enforce it on the server too (CVs already have this). Phone photo
--    formats (HEIC/HEIF, WebP) are allowed so uploads from phones keep working.
--    Anything else, e.g. HTML or SVG, is refused.
update storage.buckets
   set file_size_limit = 10485760,
       allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf']
 where id = 'id-docs';

-- 2. Internal helpers that visitors who aren't signed in have no reason to call.
--    Trigger functions keep working: privileges are checked when a trigger is
--    created, not each time it fires.
revoke execute on function public.check_job_vessel() from public, anon, authenticated;
revoke execute on function public.check_vessel_crew_capacity() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.on_admin_inbox_item() from public, anon, authenticated;

revoke execute on function public.current_user_role() from public, anon;
grant execute on function public.current_user_role() to authenticated;

-- is_org_member() and is_owner_role() stay callable by everyone: row rules on
-- several tables use them for every visitor, and they answer false when
-- nobody is signed in.

-- 3. job_owner() told anyone the employer's account for any job id. It's for
--    messaging the employer, so answer only for jobs the caller can see: an
--    open job, one they applied to, or one their own company runs.
create or replace function public.job_owner(p_job uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select m.user_id
  from public.owner_org_members m
  join public.jobs j on j.owner_org_id = m.org_id
  where j.id = p_job
    and auth.uid() is not null
    and (
      j.status = 'OPEN'
      or exists (select 1 from public.applications a where a.job_id = j.id and a.crew_user_id = auth.uid())
      or public.is_org_member(j.owner_org_id)
    )
  order by (m.role = 'owner') desc
  limit 1;
$$;

revoke execute on function public.job_owner(uuid) from public, anon;
grant execute on function public.job_owner(uuid) to authenticated;
