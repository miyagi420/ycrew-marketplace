# Google setup: Maps API key + Play Store deployment

Two separate Google things:

1. **Google Maps API key** (Google **Cloud** Console): makes the web voyage map
   draw Google map tiles instead of the built-in chart view.
2. **Google Play** (Google **Play Console**): publishing the Android app.

---

## Part 1 — Google Maps on web

### What Google Maps does (and does not do) here

- It draws the **base map only** (coastlines, sea, place names) on the **web**
  build. The iOS/Android apps always use the built-in chart view.
- Every marker comes from positions saved in Supabase (`job_locations`,
  `vessel_positions`, `crew_locations`), coarsened to roughly 10 km for privacy.
  Markers move only when someone saves a new position.
- **Google Maps does not provide vessel positions or AIS data.** Showing where
  yachts actually are in real time would need a separate AIS data provider
  (a different contract, cost and privacy review). Yachtly does not do that today.

### How the app behaves

| Situation | What users see |
|---|---|
| No `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` at build time | Chart view (Google is never contacted) |
| Key set, Google accepts it | Google map with Yachtly markers |
| Key set, Google rejects it (wrong referrer, API not enabled, billing off) or the script can't load | Chart view with "Map unavailable — showing chart view", and a console warning pointing here |
| Native iOS / Android | Chart view |

The code is in `src/components/voyage-map.tsx`; the key is read in `src/lib/env.ts`.

### Google Cloud Console steps (done by the project owner)

1. **Project.** Go to <https://console.cloud.google.com>, sign in, and create
   or pick a project (e.g. "Yachtly").
2. **Enable the API.** *APIs & Services → Library →* **Maps JavaScript API →
   Enable.** That is the only API the web app uses (Places, Geocoding,
   Directions, Roads are not used).
3. **Billing.** *Billing →* link a billing account to the project. Google
   requires one for Maps even though usage within the monthly free allowance
   is not charged. Recommended: *Billing → Budgets & alerts* → create a small
   monthly budget with email alerts.
4. **Create a browser key.** *APIs & Services → Credentials → Create
   credentials → API key* (or edit the existing key). Name it e.g.
   "Yachtly web (browser)".
5. **Restrict the key.** This is required: a browser key is always visible in
   the shipped JavaScript, so the restrictions are what protect it.
   - *Application restrictions* → **Websites** (HTTP referrers). Add exactly:
     - `http://localhost:8081/*` (Expo dev server, `npm run web`)
     - `http://localhost:8082/*` (local production preview / E2E, `scripts/serve-web.mjs`)
     - `https://yachtly-woad.vercel.app/*` (current production URL)
     - your own domain when you add one, e.g. `https://yachtly.app/*` and
       `https://www.yachtly.app/*`
     - Do **not** use `https://*.vercel.app/*`: that lets any Vercel site use
       your key. If you want Vercel preview deployments to show the map, add
       their specific URLs instead.
   - *API restrictions* → **Restrict key** → tick only **Maps JavaScript API**.
6. **Optional quota cap.** *APIs & Services → Maps JavaScript API → Quotas* →
   lower "Map loads per day" to a level you are comfortable paying for.

Changes to key restrictions can take a few minutes to apply.

### Where to put the key

`EXPO_PUBLIC_*` values are **inlined into the JavaScript bundle at build
time**, so the key must be present when the web build runs, and changing it
means rebuilding.

| Where | How |
|---|---|
| Local development | Add `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY=...` to `.env` (git-ignored; copy from `.env.example`). Restart `npm run web`. |
| Local production build | Add it to `.env.production` (git-ignored), then `npx expo export --platform web --clear` (`--clear` stops Metro reusing an old value). |
| Vercel | *Project → Settings → Environment Variables* → `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` for Production (and Preview if wanted). Redeploy after any change; a running deployment keeps the old value. |
| EAS (iOS/Android builds) | Not needed: native apps don't use this key. |

Never commit a real key. `.env`, `.env.production` and `.env.local` are
git-ignored; only the empty `*.example` files are tracked.

### Checking it works

Open the app on an allowed origin and sign in. If you see the chart view with
"Map unavailable — showing chart view", open the browser console: Google logs
the reason (e.g. `RefererNotAllowedMapError`, `ApiNotActivatedMapError`,
`BillingNotEnabledMapError`, `InvalidKeyMapError`). Fix that in Cloud Console
and reload.

---

## Part 2 — Publish to Google Play

> The up-to-date, step-by-step runbook (closed testing, signing key checks,
> `eas submit`, testers) is [docs/play-store-submission.md](play-store-submission.md).
> This section is the short overview.

### A. One-time account + tooling
1. **Google Play Developer account** — <https://play.google.com/console/signup>,
   **$25 one-time**. Provide identity details (can take a day or two to verify).
2. Install EAS: `npm i -g eas-cli`, then `eas login` (free Expo account).
3. In the project: `eas init` (links the project, writes the EAS project id into
   `app.json`).

### B. Build the Android app
- **Preview APK** (sideload on your own phone to test — no Play account needed):
  ```bash
  npm run build:android        # eas build -p android --profile preview
  ```
  EAS returns a QR/download link → install the APK directly.
- **Production AAB** (the format Play requires):
  ```bash
  eas build -p android --profile production
  ```
  EAS manages the app-signing keystore for you (Play App Signing).

### C. Create the app in Play Console
1. **Play Console → Create app**: name, default language, "App", "Free".
2. Complete the required declarations (most are forms):
   - **App content**: privacy policy URL (the app has Privacy/Terms screens —
     host them or link the Vercel URLs), data safety, ads (none), content rating
     questionnaire, target audience (18+; the app enforces 18+ at signup),
     government apps (no).
   - **Store listing**: short + full description, app icon (512×512), feature
     graphic (1024×500), at least 2 phone screenshots.

### D. Release to a test track first
1. **Testing → Internal testing → Create release.**
2. Upload the **AAB** from EAS (or `eas submit -p android` to upload directly —
   see below).
3. Add testers by email, share the opt-in link, install from Play on a real
   device. Iterate here freely.

### E. Submit / promote to production
```bash
eas submit -p android            # uploads the latest production build to Play
```
Then in Play Console: **Production → Create release** → roll out. First review
typically takes a few hours to a few days.

> **Payments note:** once subscriptions are enabled, Play requires **Google Play
> Billing** for them (via RevenueCat, already scaffolded) — not an external
> processor. Set up the subscription products in Play Console before that
> release.

---

## Native maps (Android) — later

The voyage map currently renders real tiles on **web** only; native shows the
offline chart. To enable real maps in the Android app:

1. Enable **Maps SDK for Android** and create a **separate** key restricted to
   *Android apps* (package `com.yachtly.app` + your signing SHA-1). Don't reuse
   the browser key.
2. Add to `app.json`:
   ```json
   "android": {
     "package": "com.yachtly.app",
     "config": { "googleMaps": { "apiKey": "YOUR_ANDROID_MAPS_KEY" } }
   }
   ```
3. Add `react-native-maps` and render it on native in `src/components/voyage-map.tsx`
   (the web branch stays as-is). Then rebuild with EAS.

---

## What's missing for the map to be "fully working"

| Item | Status |
|---|---|
| Owners set a job's location on posting | ✅ done (`upsertJobLocation`) |
| Crew share their location (opt-in) | ✅ done (`upsertCrewLocation`) |
| Map shows saved points; updates when positions are saved | ✅ done |
| Chart view when no key, key rejected or no coordinates | ✅ done |
| Google tiles on web | ✅ when `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` is set and restricted as above |
| Google tiles on native Android | ⏳ needs Maps SDK for Android + `react-native-maps` (later) |
| Cloud DB has the location tables | ✅ applied to the production project |
| Live vessel positions (AIS) | ❌ not provided by Google Maps; would need a separate AIS provider |
