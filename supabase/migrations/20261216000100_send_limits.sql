-- Sending limits per account, so one account can't flood other people's
-- chats or the admin inbox (each report and support message notifies every
-- admin). Over the limit the insert fails with SQLSTATE PT429, which the API
-- returns as HTTP 429 with code "PT429"; the app shows "try again later".
--
--   messages          20 a minute, 300 an hour   (per sender)
--   user_reports       5 an hour,   20 a day     (per reporter)
--   support_messages   5 an hour,   20 a day     (per account)
--
-- Inserts made without a signed-in user (service role, seed scripts) are not
-- limited. The timestamps are set by the server here, so a client can't
-- back-date rows to slip under the limit.

create index if not exists messages_sender_sent on public.messages (sender_id, sent_at);
create index if not exists user_reports_reporter_created on public.user_reports (reporter_id, created_at);
create index if not exists support_messages_user_created on public.support_messages (user_id, created_at);

create or replace function public.enforce_send_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  short_n int;
  long_n int;
  short_max int;
  long_max int;
begin
  if me is null then
    return new;
  end if;

  -- One check at a time per account and table, so parallel sends can't all
  -- pass the count together.
  perform pg_advisory_xact_lock(hashtextextended('send_limit:' || tg_table_name || ':' || me::text, 0));

  if tg_table_name = 'messages' then
    new.sent_at := now();
    short_max := 20; long_max := 300;
    select count(*) filter (where sent_at > now() - interval '1 minute'),
           count(*)
      into short_n, long_n
      from public.messages
     where sender_id = me and sent_at > now() - interval '1 hour';
  elsif tg_table_name = 'user_reports' then
    new.created_at := now();
    short_max := 5; long_max := 20;
    select count(*) filter (where created_at > now() - interval '1 hour'),
           count(*)
      into short_n, long_n
      from public.user_reports
     where reporter_id = me and created_at > now() - interval '1 day';
  elsif tg_table_name = 'support_messages' then
    new.created_at := now();
    short_max := 5; long_max := 20;
    select count(*) filter (where created_at > now() - interval '1 hour'),
           count(*)
      into short_n, long_n
      from public.support_messages
     where user_id = me and created_at > now() - interval '1 day';
  else
    return new;
  end if;

  if short_n >= short_max or long_n >= long_max then
    raise sqlstate 'PT429' using message = 'rate_limited', detail = 'Too many sent recently. Try again later.';
  end if;
  return new;
end;
$$;

revoke all on function public.enforce_send_limit() from public, anon, authenticated;

drop trigger if exists messages_send_limit on public.messages;
create trigger messages_send_limit before insert on public.messages
  for each row execute function public.enforce_send_limit();

drop trigger if exists user_reports_send_limit on public.user_reports;
create trigger user_reports_send_limit before insert on public.user_reports
  for each row execute function public.enforce_send_limit();

drop trigger if exists support_messages_send_limit on public.support_messages;
create trigger support_messages_send_limit before insert on public.support_messages
  for each row execute function public.enforce_send_limit();
