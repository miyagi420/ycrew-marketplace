-- Explicit Data API grants for signed-in users.
--
-- Newer Supabase projects no longer grant table privileges to the API roles
-- by default (the new production project answered "permission denied for
-- table" where older projects returned RLS-filtered rows). Grant what the app
-- needs to `authenticated`; RLS policies remain the row-level gate.
-- `anon` gets nothing: no screen reads data before sign-in.
-- Idempotent: on projects that already had these grants, nothing changes.

grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
-- App functions used by RLS policies or called as RPCs (not pgvector's own).
grant execute on function
  public.current_user_role(),
  public.is_owner_role(),
  public.is_org_member(uuid),
  public.is_end_user(),
  public.job_owner(uuid),
  public.can_message(uuid),
  public.create_owner_org(text, text),
  public.transition_application(uuid, application_status)
to authenticated;

-- Future tables/functions created by migrations get the same treatment, so a
-- new table is reachable as soon as it has RLS policies (every table MUST
-- enable RLS — see CLAUDE.md security rules).
alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public
  grant usage, select on sequences to authenticated;
alter default privileges in schema public
  grant execute on functions to authenticated;

-- Re-apply Phase 0 restrictions that the blanket grant above would undo
-- (see 20261130000000_security_hardening.sql, S2 / S6 / S7).
revoke update on public.users from anon, authenticated;
revoke update on public.applications from anon, authenticated;
revoke update on public.messages from anon, authenticated;
grant update (read_at) on public.messages to authenticated;
