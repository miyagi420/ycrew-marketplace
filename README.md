# Yachtly — Yacht Crew Marketplace

A professional hiring platform for yacht crew. Crew keep a structured profile
and apply to jobs; employers post jobs, rank their applicants and move them
through a hiring pipeline; applicants and employers chat in realtime.
Employers pay, crew never pay — see
[ADR-0002](docs/adr/0002-employer-paid-self-service.md). Cross-platform: **iOS, Android, and
web** from one Expo codebase, backed by Supabase.

> **Yachtly** is the app name. Run a trademark + App Store / Play Store name
> check before publishing to confirm it's clear in your markets.

## Stack

- **App**: Expo (React Native + Expo Router), NativeWind, i18n (EN/FR/IT/ES)
- **Backend**: Supabase (Postgres + RLS, Auth, Realtime, Edge Functions)
- **Matching**: deterministic scorer in a Supabase Edge Function (+ client fallback)
- **Payments**: not built yet — planned employer plans on the web via Stripe Billing (ADR-0002)
- **Tests**: Node contract tests, a security suite that attacks a local Supabase
  stack (RLS + Edge Functions), and Playwright E2E — all run in CI

## Quick start (local)

Prerequisites: Node 20+, Docker Desktop (for local Supabase).

```bash
npm install
npx supabase start          # local Postgres + Auth + Storage + Realtime
npm run seed                # demo data + 11 RLS assertions
npm run web                 # open the app (http://localhost:8081)
```

Demo logins (password `Passw0rd!`): `crew@demo.test`, `owner@demo.test`, `admin@demo.test` (reviews ID documents).

The live site has the same `crew@demo.test` and `owner@demo.test` logins for trying the app (no admin
account there). They are created by `scripts/seed-demo-live.mjs`, which needs the live service-role key in
`SUPABASE_SERVICE_ROLE_KEY` (never commit it); its sample company, boat and job are labeled "Demo —".

Run on a device: `npm run ios` / `npm run android` (Expo).

## Scripts

| Script | Does |
|---|---|
| `npm run web` / `ios` / `android` | Run the app |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Node contract tests (matching) |
| `npm run test:security` | Security regression suite against local Supabase (RLS, RPCs, Edge Functions) |
| `npm run e2e` | Playwright end-to-end. Needs local Supabase and a `dist/` built with the **local** env (`set -a; . ./.env; set +a; npx expo export --platform web --clear`); a plain export uses `.env.production`, and the test refuses to run against it |
| `npm run db:start` / `db:stop` / `db:reset` | Local Supabase stack |
| `npm run seed` | Seed demo data + RLS checks |
| `npm run web:build` | Export the web build to `dist/` |
| `npm run db:push` / `functions:deploy` | Push schema / deploy edge functions to cloud |
| `npm run build:android` / `build:ios` | EAS native builds |

## Maps and locations

On **web**, the map is drawn with [MapLibre](https://maplibre.org) and free
[OpenFreeMap](https://openfreemap.org) tiles (OpenStreetMap data): no API key,
account or billing. If the browser can't draw it (no WebGL, tiles unreachable),
and in the iOS/Android apps, the app shows its built-in chart view instead.

The map only draws coastlines and place names. It does **not** provide vessel
positions or AIS data: markers are positions saved in Supabase (coarsened to
~10 km). Live vessel tracking would need a separate AIS provider.

Location data is stored in Supabase:

- `job_locations`: public coordinates for open crew offers.
- `vessel_positions`: latest vessel positions for owned/open-job vessels.
- `crew_locations`: crew opt-in locations; owners only see shared rows.

Set `EXPO_PUBLIC_USE_MATCH_EDGE_FUNCTIONS=true` in production; local builds use
the client scorer unless you also run the Supabase Edge Function runtime.

## Deploying / trying it beyond local

See **[docs/DEPLOY.md](docs/DEPLOY.md)** — a step-by-step runbook to deploy with
free accounts: cloud Supabase → public web URL (Vercel) → Android preview APK
(EAS). iOS and the app stores come later (paid developer accounts).

## Project docs

- [docs/PRD.md](docs/PRD.md) — product decisions + build order
- [docs/prd-vertical-slice.md](docs/prd-vertical-slice.md) — the slice PRD (issue #1)
- [docs/adr/0001-cross-platform-expo-supabase.md](docs/adr/0001-cross-platform-expo-supabase.md) — stack decision
- [development-plan.md](development-plan.md) — full product blueprint
- `reference/legacy-next/` — the original Next.js mockup, kept as design reference
