-- Feature gaps (2026-12): job details for applicants, employer names, applicant
-- verification badge, ID review by platform admins, and notifications
-- (in-app + push + email).
-- Additive and idempotent. Regression tests: tests/security/rls.security.test.mjs

-- ---------------------------------------------------------------------------
-- 1. Applicants keep read access to a job they applied to, even after the
--    employer closes it (otherwise "My applications" loses the job title).
--    security definer avoids policy recursion (applications -> jobs -> applications).
-- ---------------------------------------------------------------------------
create or replace function public.has_applied(p_job uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.applications
    where job_id = p_job and crew_user_id = auth.uid()
  );
$$;

revoke execute on function public.has_applied(uuid) from public, anon;
grant execute on function public.has_applied(uuid) to authenticated;

drop policy if exists jobs_select on public.jobs;
create policy jobs_select on public.jobs
  for select using (
    status = 'OPEN'
    or public.is_org_member(owner_org_id)
    or public.has_applied(id)
  );

drop policy if exists job_locations_select on public.job_locations;
create policy job_locations_select on public.job_locations
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.jobs j
      where j.id = job_id
        and (j.status = 'OPEN' or public.is_org_member(j.owner_org_id) or public.has_applied(j.id))
    )
  );

-- ---------------------------------------------------------------------------
-- 2. Employer display names for jobs. Organisations stay private (members
--    only); this returns just the name, and only for jobs the caller can see.
-- ---------------------------------------------------------------------------
create or replace function public.job_employer_names(p_jobs uuid[])
returns table (job_id uuid, employer text)
language sql
stable
security definer
set search_path = public
as $$
  select j.id, o.name
  from public.jobs j
  join public.owner_orgs o on o.id = j.owner_org_id
  where j.id = any (p_jobs)
    and (j.status = 'OPEN' or public.is_org_member(j.owner_org_id) or public.has_applied(j.id));
$$;

revoke execute on function public.job_employer_names(uuid[]) from public, anon;
grant execute on function public.job_employer_names(uuid[]) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. "ID verified" badge. Only the person themself or someone with a hiring
--    relationship (see can_message) learns the result; everyone else gets null.
-- ---------------------------------------------------------------------------
create or replace function public.is_identity_verified(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_user = auth.uid() or public.can_message(p_user) then exists (
      select 1 from public.verifications where user_id = p_user and kyc_status = 'verified'
    )
    else null
  end;
$$;

revoke execute on function public.is_identity_verified(uuid) from public, anon;
grant execute on function public.is_identity_verified(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. ID review by platform admins. ADMIN is granted by the service role only
--    (S1). Admins review through review_verification(); there is still no
--    direct write path to the review fields for any end user.
-- ---------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_user_role() = 'ADMIN', false);
$$;

revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- The S4 guard now keys off the database role of the writer: direct writes by
-- end users (anon/authenticated) always reset the review; writes made inside
-- review_verification() run as the function owner and are kept.
create or replace function public.guard_verification_review()
returns trigger
language plpgsql
as $$
begin
  if current_user in ('anon', 'authenticated') then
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

create or replace function public.admin_verification_queue()
returns table (
  user_id      uuid,
  email        text,
  account_role text,
  display_name text,
  doc_path     text,
  kyc_status   text,
  notes        text,
  submitted_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  return query
    select v.user_id,
           u.email,
           u.role::text,
           coalesce(nullif(cp.name, ''), au.raw_user_meta_data ->> 'name', ''),
           v.doc_path,
           v.kyc_status,
           v.notes,
           v.updated_at
    from public.verifications v
    join public.users u on u.id = v.user_id
    left join public.crew_profiles cp on cp.user_id = v.user_id
    left join auth.users au on au.id = v.user_id
    where v.doc_path is not null
    order by (v.kyc_status = 'pending') desc, v.updated_at asc;
end;
$$;

revoke execute on function public.admin_verification_queue() from public, anon;
grant execute on function public.admin_verification_queue() to authenticated;

-- Admins may read uploaded ID documents (to review them); nobody else beyond
-- the uploader can.
drop policy if exists "id docs read admin" on storage.objects;
create policy "id docs read admin" on storage.objects
  for select using (bucket_id = 'id-docs' and public.is_admin());

-- ---------------------------------------------------------------------------
-- 5. Notifications. Rows are written only by the triggers below (security
--    definer); users read their own and may only set read_at.
-- ---------------------------------------------------------------------------
create table if not exists public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.users (id) on delete cascade,
  kind       text not null,
  params     jsonb not null default '{}',
  link       text,
  created_at timestamptz not null default now(),
  read_at    timestamptz
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);

alter table public.notifications enable row level security;
drop policy if exists notifications_select_own on public.notifications;
create policy notifications_select_own on public.notifications
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists notifications_update_own on public.notifications;
create policy notifications_update_own on public.notifications
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke insert, update, delete on public.notifications from anon, authenticated;
grant update (read_at) on public.notifications to authenticated;

-- Per-user delivery settings. `locale` lets push/email speak the user's language.
create table if not exists public.notification_settings (
  user_id       uuid primary key references public.users (id) on delete cascade,
  push_enabled  boolean not null default true,
  email_enabled boolean not null default true,
  locale        text not null default 'en' check (locale in ('en', 'es', 'fr', 'it')),
  updated_at    timestamptz not null default now()
);

alter table public.notification_settings enable row level security;
drop policy if exists notif_settings_own on public.notification_settings;
create policy notif_settings_own on public.notification_settings
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop trigger if exists t_notif_settings_updated on public.notification_settings;
create trigger t_notif_settings_updated before update on public.notification_settings
  for each row execute function public.set_updated_at();

-- Expo push tokens, one row per device. Registered through an RPC so a device
-- that switches accounts moves its token to the signed-in user.
create table if not exists public.push_tokens (
  token      text primary key,
  user_id    uuid not null references public.users (id) on delete cascade,
  platform   text,
  updated_at timestamptz not null default now()
);
create index if not exists push_tokens_user_idx on public.push_tokens (user_id);

alter table public.push_tokens enable row level security;
drop policy if exists push_tokens_select_own on public.push_tokens;
create policy push_tokens_select_own on public.push_tokens
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists push_tokens_delete_own on public.push_tokens;
create policy push_tokens_delete_own on public.push_tokens
  for delete to authenticated using (user_id = (select auth.uid()));
revoke insert, update on public.push_tokens from anon, authenticated;

create or replace function public.register_push_token(p_token text, p_platform text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if p_token is null or p_token !~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]+\]$' then
    raise exception 'invalid push token' using errcode = '22023';
  end if;
  insert into public.push_tokens (token, user_id, platform, updated_at)
  values (p_token, auth.uid(), left(p_platform, 16), now())
  on conflict (token) do update
    set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();
end;
$$;

revoke execute on function public.register_push_token(text, text) from public, anon;
grant execute on function public.register_push_token(text, text) to authenticated;

-- Internal: create a notification. Never callable through the API.
create or replace function public.notify_user(p_user uuid, p_kind text, p_params jsonb, p_link text)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.notifications (user_id, kind, params, link)
  values (p_user, p_kind, coalesce(p_params, '{}'), p_link);
$$;

revoke execute on function public.notify_user(uuid, text, jsonb, text) from public, anon, authenticated;

-- New application -> every member of the hiring org.
create or replace function public.on_application_created()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_title text;
  v_org   uuid;
  v_name  text;
begin
  select title, owner_org_id into v_title, v_org from public.jobs where id = new.job_id;
  select nullif(name, '') into v_name from public.crew_profiles where user_id = new.crew_user_id;
  perform public.notify_user(
    m.user_id, 'new_applicant',
    jsonb_build_object('job', v_title, 'name', coalesce(v_name, '')),
    '/job/' || new.job_id
  )
  from public.owner_org_members m
  where m.org_id = v_org;
  return new;
end;
$$;

drop trigger if exists t_applications_notify_created on public.applications;
create trigger t_applications_notify_created
  after insert on public.applications
  for each row execute function public.on_application_created();

-- Status change -> the applicant (or, on withdrawal, the hiring org).
create or replace function public.on_application_status_changed()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_title text;
  v_org   uuid;
  v_name  text;
begin
  if new.status is not distinct from old.status then
    return new;
  end if;
  select title, owner_org_id into v_title, v_org from public.jobs where id = new.job_id;
  if new.status = 'WITHDRAWN' then
    select nullif(name, '') into v_name from public.crew_profiles where user_id = new.crew_user_id;
    perform public.notify_user(
      m.user_id, 'applicant_withdrew',
      jsonb_build_object('job', v_title, 'name', coalesce(v_name, '')),
      '/job/' || new.job_id
    )
    from public.owner_org_members m
    where m.org_id = v_org;
  else
    perform public.notify_user(
      new.crew_user_id, 'application_status',
      jsonb_build_object('job', v_title, 'status', new.status::text),
      '/listing/' || new.job_id
    );
  end if;
  return new;
end;
$$;

drop trigger if exists t_applications_notify_status on public.applications;
create trigger t_applications_notify_status
  after update of status on public.applications
  for each row execute function public.on_application_status_changed();

-- New chat message -> the receiver. No message text is copied: the push only
-- says who wrote (the conversation itself stays in the messages table).
create or replace function public.on_message_created()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  select nullif(name, '') into v_name from public.crew_profiles where user_id = new.sender_id;
  if v_name is null then
    select o.name into v_name
    from public.owner_org_members m
    join public.owner_orgs o on o.id = m.org_id
    where m.user_id = new.sender_id
    order by m.created_at
    limit 1;
  end if;
  perform public.notify_user(
    new.receiver_id, 'message',
    jsonb_build_object('name', coalesce(v_name, '')),
    '/chat/' || new.sender_id
  );
  return new;
end;
$$;

drop trigger if exists t_messages_notify on public.messages;
create trigger t_messages_notify
  after insert on public.messages
  for each row execute function public.on_message_created();

-- Identity review decided -> the user.
create or replace function public.review_verification(p_user uuid, p_approve boolean, p_note text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  if p_user = auth.uid() then
    raise exception 'you cannot review your own document' using errcode = '42501';
  end if;
  update public.verifications
  set kyc_status = case when p_approve then 'verified' else 'rejected' end,
      last_reviewed_at = now(),
      reviewed_by = auth.uid()::text,
      notes = nullif(trim(coalesce(p_note, '')), '')
  where user_id = p_user and doc_path is not null;
  if not found then
    raise exception 'nothing to review' using errcode = 'P0002';
  end if;
  perform public.notify_user(
    p_user,
    case when p_approve then 'id_verified' else 'id_rejected' end,
    '{}'::jsonb,
    '/id-verification'
  );
end;
$$;

revoke execute on function public.review_verification(uuid, boolean, text) from public, anon;
grant execute on function public.review_verification(uuid, boolean, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Push + email delivery. Each new notification asks the `notify` Edge
--    Function to deliver it. Off until both Vault secrets exist:
--      select vault.create_secret('https://<project-ref>.supabase.co', 'project_url');
--      select vault.create_secret('<long random string>', 'notify_secret');
--    and the same NOTIFY_SECRET is set on the function (docs/NOTIFICATIONS.md).
-- ---------------------------------------------------------------------------
create extension if not exists pg_net;

create or replace function public.dispatch_notification()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_url    text;
  v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'project_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'notify_secret';
  if v_url is null or v_secret is null then
    return new;
  end if;
  perform net.http_post(
    url := rtrim(v_url, '/') || '/functions/v1/notify',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-secret', v_secret),
    body := jsonb_build_object('id', new.id)
  );
  return new;
exception when others then
  -- Delivery is best effort; never block the action that caused it.
  raise warning 'notification dispatch failed: %', sqlerrm;
  return new;
end;
$$;

drop trigger if exists t_notifications_dispatch on public.notifications;
create trigger t_notifications_dispatch
  after insert on public.notifications
  for each row execute function public.dispatch_notification();

-- Live in-app updates.
do $$
begin
  alter publication supabase_realtime add table public.notifications;
exception when duplicate_object then null;
end;
$$;

-- Trigger functions are not API endpoints.
revoke execute on function
  public.on_application_created(),
  public.on_application_status_changed(),
  public.on_message_created(),
  public.dispatch_notification()
from public, anon, authenticated;
