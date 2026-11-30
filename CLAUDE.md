# CLAUDE.md

**Yachtly** — a professional hiring platform for yacht crew. Employers (captains, owners, management companies) post jobs and run a hiring pipeline. Crew keep a structured profile and apply. **Employers pay; crew never pay.** Yachtly is self-service software, **not** a recruitment/placement agency (see `docs/adr/0002-employer-paid-self-service.md`).

## Stack (facts — verify before changing)

- **App:** Expo SDK 56 (React Native + Expo Router, react-native-web) → iOS, Android, web from `src/`. NativeWind styling, i18next (EN/ES/FR/IT — every user-facing string goes in all four `src/i18n/locales/*.json`).
- **Backend:** Supabase — Postgres + RLS (`supabase/migrations/`), Auth, Realtime, Storage, Edge Functions (`supabase/functions/`). There is no API server.
- **Not used:** Next.js and Prisma. `reference/legacy-next/` and `prisma/schema.prisma` are a historical mockup only; the migrations are the source of truth for the data model.

## Security rules (non-negotiable)

- **RLS is the authorization layer.** Every table has RLS enabled. Never rely on client-side checks for access.
- **Clients never write server-managed fields:** `users.role/status`, any `verified`/`kyc_status`/review field, application `status`, billing state. Change state through `security definer` RPCs that check the caller (e.g. `transition_application`) or service-role Edge Functions.
- **Edge Functions using the service role must first verify the caller's JWT *and* their right to the specific resource.**
- **The app's role comes from `public.users`**, never from `user_metadata` (user-editable).
- Every new policy, RPC or Edge Function gets an attack test in `tests/security/rls.security.test.mjs` (run against the local stack: `npx supabase start && npm run test:security`).
- Don't collect protected or sensitive attributes (gender, age/DOB, religion, lifestyle, nationality as a filter). Medical-certificate data is minimised and opt-in.

## Product rules (from ADR-0002 — keep Yachtly out of "recruitment agency" territory)

- No crew-paid features that affect visibility, ranking or access to jobs.
- No per-hire/success fees. Yachtly does not hold contracts, wages or escrow.
- Matching is an employer-run search/filter with reasons shown — never "we picked your crew"; no ranking of the whole crew database for an employer.

## Commands

`npm run typecheck` · `npm test` (unit) · `npm run test:security` (needs local Supabase) · `npm run e2e` (needs `dist/` built against local Supabase) · `npm run seed`.

## Agent skills

### Issue tracker

Issues and PRDs live as **GitHub issues** in `miyagi420/ycrew-marketplace`, managed via the `gh` CLI. See `docs/agents/issue-tracker.md`.

> Prerequisite: install the GitHub CLI (`gh`) and run `gh auth login` before the `gh`-based skills (`to-issues`, `triage`, `to-prd`) will work.

### Triage labels

Five canonical triage roles, using the default label strings (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout — one `CONTEXT.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.
