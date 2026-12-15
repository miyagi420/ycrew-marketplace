-- Safety in chat, and a support inbox (December 2026 audit, B9).
--
-- 1. Block: either person in a conversation can block the other. While a
--    block exists, neither can send the other a message.
-- 2. Report: a person can report someone they have a conversation with. The
--    report holds a reason and optional details, never message content.
-- 3. Platform admins see reports and Contact Us messages in the app and get a
--    notification (push, and email where configured) for each new one. The
--    notification carries no content.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
-- True when the caller and p_other have exchanged at least one message.
create or replace function public.has_conversation_with(p_other uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.messages m
    where (m.sender_id = auth.uid() and m.receiver_id = p_other)
       or (m.sender_id = p_other and m.receiver_id = auth.uid())
  );
$$;

revoke execute on function public.has_conversation_with(uuid) from public, anon;
grant execute on function public.has_conversation_with(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 1. Blocks
-- ---------------------------------------------------------------------------
create table if not exists public.user_blocks (
  blocker_id uuid not null references public.users (id) on delete cascade,
  blocked_id uuid not null references public.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint user_blocks_not_self check (blocker_id <> blocked_id)
);
create index if not exists user_blocks_blocked on public.user_blocks (blocked_id);

alter table public.user_blocks enable row level security;

drop policy if exists user_blocks_select_own on public.user_blocks;
create policy user_blocks_select_own on public.user_blocks
  for select to authenticated using (blocker_id = (select auth.uid()));

drop policy if exists user_blocks_insert_own on public.user_blocks;
create policy user_blocks_insert_own on public.user_blocks
  for insert to authenticated with check (
    blocker_id = (select auth.uid())
    and (public.can_message(blocked_id) or public.has_conversation_with(blocked_id))
  );

drop policy if exists user_blocks_delete_own on public.user_blocks;
create policy user_blocks_delete_own on public.user_blocks
  for delete to authenticated using (blocker_id = (select auth.uid()));

revoke update on public.user_blocks from anon, authenticated;
grant select, insert, update, delete on public.user_blocks to service_role;

-- True when either the caller or p_other has blocked the other.
create or replace function public.is_blocked_with(p_other uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_blocks b
    where (b.blocker_id = auth.uid() and b.blocked_id = p_other)
       or (b.blocker_id = p_other and b.blocked_id = auth.uid())
  );
$$;

revoke execute on function public.is_blocked_with(uuid) from public, anon;
grant execute on function public.is_blocked_with(uuid) to authenticated;

-- Messages: the S6 rule, plus no messages while a block exists either way.
drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages
  for insert to authenticated with check (
    sender_id = (select auth.uid())
    and receiver_id <> sender_id
    and thread_id = least(sender_id::text collate "C", receiver_id::text collate "C")
                    || '_' ||
                    greatest(sender_id::text collate "C", receiver_id::text collate "C")
    and public.can_message(receiver_id)
    and not public.is_blocked_with(receiver_id)
  );

-- ---------------------------------------------------------------------------
-- 2. Reports
-- ---------------------------------------------------------------------------
create table if not exists public.user_reports (
  id          uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.users (id) on delete cascade,
  reported_id uuid references public.users (id) on delete set null,
  reason      text not null
              check (reason in ('spam', 'harassment', 'scam', 'inappropriate', 'other')),
  details     text check (details is null or char_length(details) <= 2000),
  status      text not null default 'open' check (status in ('open', 'closed')),
  created_at  timestamptz not null default now()
);
create index if not exists user_reports_status on public.user_reports (status, created_at);
create index if not exists user_reports_reporter on public.user_reports (reporter_id);
create index if not exists user_reports_reported on public.user_reports (reported_id);

alter table public.user_reports enable row level security;

drop policy if exists user_reports_select_own on public.user_reports;
create policy user_reports_select_own on public.user_reports
  for select to authenticated using (reporter_id = (select auth.uid()));

drop policy if exists user_reports_insert_own on public.user_reports;
create policy user_reports_insert_own on public.user_reports
  for insert to authenticated with check (
    reporter_id = (select auth.uid())
    and reported_id is not null
    and reported_id <> reporter_id
    and status = 'open'
    and (public.can_message(reported_id) or public.has_conversation_with(reported_id))
  );

revoke update, delete on public.user_reports from anon, authenticated;
grant select, insert, update, delete on public.user_reports to service_role;

-- ---------------------------------------------------------------------------
-- 3. Support messages: users cannot set the status themselves
-- ---------------------------------------------------------------------------
drop policy if exists support_insert_own on public.support_messages;
create policy support_insert_own on public.support_messages
  for insert to authenticated with check (user_id = (select auth.uid()) and status = 'open');

revoke update, delete on public.support_messages from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Admin inbox
-- ---------------------------------------------------------------------------
create or replace function public.admin_reports_queue()
returns table (
  id             uuid,
  reason         text,
  details        text,
  status         text,
  created_at     timestamptz,
  reporter_email text,
  reporter_name  text,
  reported_id    uuid,
  reported_email text,
  reported_name  text,
  reported_role  text,
  reports_against bigint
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
    select r.id, r.reason, r.details, r.status, r.created_at,
           ru.email,
           coalesce(nullif(rcp.name, ''), rau.raw_user_meta_data ->> 'name', ''),
           r.reported_id,
           tu.email,
           coalesce(nullif(tcp.name, ''), tau.raw_user_meta_data ->> 'name', ''),
           tu.role::text,
           (select count(*) from public.user_reports x where x.reported_id = r.reported_id)
    from public.user_reports r
    join public.users ru on ru.id = r.reporter_id
    left join public.crew_profiles rcp on rcp.user_id = r.reporter_id
    left join auth.users rau on rau.id = r.reporter_id
    left join public.users tu on tu.id = r.reported_id
    left join public.crew_profiles tcp on tcp.user_id = r.reported_id
    left join auth.users tau on tau.id = r.reported_id
    order by (r.status = 'open') desc, r.created_at asc;
end;
$$;

create or replace function public.admin_support_queue()
returns table (
  id           uuid,
  subject      text,
  body         text,
  status       text,
  created_at   timestamptz,
  email        text,
  display_name text,
  account_role text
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
    select s.id, s.subject, s.body, s.status, s.created_at,
           u.email,
           coalesce(nullif(cp.name, ''), au.raw_user_meta_data ->> 'name', ''),
           u.role::text
    from public.support_messages s
    join public.users u on u.id = s.user_id
    left join public.crew_profiles cp on cp.user_id = s.user_id
    left join auth.users au on au.id = s.user_id
    order by (s.status = 'open') desc, s.created_at asc;
end;
$$;

-- Close (or reopen) a report or a support message.
create or replace function public.admin_set_inbox_status(p_kind text, p_id uuid, p_closed boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text := case when p_closed then 'closed' else 'open' end;
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  if p_kind = 'report' then
    update public.user_reports set status = v_status where id = p_id;
  elsif p_kind = 'support' then
    update public.support_messages set status = v_status where id = p_id;
  else
    raise exception 'unknown inbox %', p_kind using errcode = '22023';
  end if;
  if not found then
    raise exception 'not found' using errcode = 'P0002';
  end if;
end;
$$;

revoke execute on function public.admin_reports_queue() from public, anon;
revoke execute on function public.admin_support_queue() from public, anon;
revoke execute on function public.admin_set_inbox_status(text, uuid, boolean) from public, anon;
grant execute on function public.admin_reports_queue() to authenticated;
grant execute on function public.admin_support_queue() to authenticated;
grant execute on function public.admin_set_inbox_status(text, uuid, boolean) to authenticated;

-- New report or support message -> every platform admin. No content is sent.
create or replace function public.on_admin_inbox_item()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.notify_user(
    u.id,
    case when tg_table_name = 'user_reports' then 'admin_report' else 'admin_support' end,
    '{}'::jsonb,
    '/admin'
  )
  from public.users u
  where u.role = 'ADMIN';
  return new;
end;
$$;

drop trigger if exists t_user_reports_notify on public.user_reports;
create trigger t_user_reports_notify
  after insert on public.user_reports
  for each row execute function public.on_admin_inbox_item();

drop trigger if exists t_support_messages_notify on public.support_messages;
create trigger t_support_messages_notify
  after insert on public.support_messages
  for each row execute function public.on_admin_inbox_item();
