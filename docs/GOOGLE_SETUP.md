# Google setup: Play Store deployment

Part 2 covers publishing the Android app in Google Play Console. The web map
no longer uses Google (Part 1).

---

## Part 1 — Web map (no Google key needed any more)

The web map now uses MapLibre with free OpenFreeMap tiles (OpenStreetMap data),
so it needs no Google Maps key and no Google Cloud billing. The code is in
`src/components/web-map.web.tsx`. You can delete `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY`
from your `.env` files and from Vercel, and disable or delete that key in
Google Cloud Console.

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
   *Android apps* (package `com.yachtly.app` + your signing SHA-1).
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
| Chart view on native, or when the web map can't load | ✅ done |
| Real map tiles on web | ✅ MapLibre + OpenFreeMap, no key or billing |
| Google tiles on native Android | ⏳ needs Maps SDK for Android + `react-native-maps` (later) |
| Cloud DB has the location tables | ✅ applied to the production project |
| Live vessel positions (AIS) | ❌ not provided by any map tiles; would need a separate AIS provider |
