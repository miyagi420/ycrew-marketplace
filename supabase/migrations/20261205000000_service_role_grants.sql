-- Data API grants for the service role.
--
-- Like `authenticated` (see 20261130000200_explicit_api_grants.sql), the new
-- production project gave `service_role` no table privileges, so every Edge
-- Function that reads tables with the service-role key (account export,
-- match-crew-to-job, notify) and admin scripts got "permission denied for
-- table ...". Older projects granted this by default, which is why the local
-- stack never showed it.
--
-- service_role is the server-only key (never shipped to clients) and already
-- bypasses RLS by design; this restores the standard Supabase grants for it.
-- Edge Functions must still verify the caller before using it (CLAUDE.md).
-- Tables and sequences only: the functions call no RPCs with this key.
-- Idempotent: on projects that already had these grants, nothing changes.

grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

alter default privileges in schema public
  grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public
  grant usage, select on sequences to service_role;
