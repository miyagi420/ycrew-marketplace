# Google Play Store — Submission Runbook (Yachtly)

Status: web is live (Vercel) and fully QA'd. This doc covers everything still
needed to get the Android app into the Play Store. Items marked **[needs you]**
require your Google/Expo accounts or a human decision; the rest I can run.

---

## 0. Pre-flight (current state)

- `app.json`: name **Yachtly**, package **com.yachtly.app**, version **1.0.0** ✅
- `eas.json`: production profile builds an **AAB** (no `buildType`, defaults to
  app-bundle) and points at cloud Supabase ✅
- Maps key in `eas.json` is a placeholder — **fine**: the map is web-only
  (`VoyageMap` renders Google Maps JS on web; the native Android build does not
  use it), so no Android Maps SDK key is required.
- EAS is **not initialised** yet (no `projectId` in `app.json`).

---

## 1. Build the signed Android App Bundle (free)

```bash
npm i -g eas-cli
eas login                              # [needs you] free Expo account
eas init                               # writes projectId into app.json
eas build -p android --profile production
```

EAS builds in the cloud (~15–30 min in the free queue) and returns a signed
`.aab`. **First native build risk:** the app runs RN 0.85 + Reanimated 4 +
React Compiler — none of it has been compiled natively yet, so expect to fix one
or two build errors on the first run.

> Keystore: let EAS generate and manage it (default). Save the credentials it
> shows — losing the upload key means you can't update the app later.

---

## 2. Create the app in Play Console **[needs you — $25 account]**

1. Pay the one-time **$25** Google Play Developer fee and complete **identity
   verification** (can take a day or two).
2. **Create app**: name **Yachtly**, type **App**, **Free**, default language
   **English (US)**.

### ⚠️ The 12-tester / 14-day rule
New **personal** developer accounts must run a **closed test with ≥12 testers
for 14 continuous days** before Google unlocks production. Plan for this: upload
the AAB to a **Closed testing** track first, invite 12+ testers (emails), keep
them opted-in for 14 days, *then* promote to production. (Organisation accounts
with D-U-N-S are exempt but harder to register.)

---

## 3. Store listing content (ready to paste)

**App name (30 chars max):**
```
Yachtly
```

**Short description (80 chars max):**
```
Verified yacht crew meet vetted roles. Find work or hire crew — the handshake, handled.
```
*(86 chars — trim to:)*
```
Verified yacht crew, vetted roles. Find work or hire crew, handled end to end.
```

**Full description (4000 chars max):**
```
Yachtly is the two-sided marketplace where yacht owners and captains meet vetted,
verified crew — and where crew find their next voyage.

FOR CREW
• Build a verified profile: roles, experience, certifications (STCW and more),
  languages, day rate, and availability.
• Browse open voyages on a live map or list, filtered to roles that fit you.
• Apply with one tap and track every application from "Applied" to "Offer".
• Message owners directly once you've applied.

FOR OWNERS & CAPTAINS
• Post a role in minutes: title, position, start date, experience, day rate,
  and required certifications.
• See ranked candidates with a transparent match score and the reasons behind it.
• Move applicants through a clear pipeline: shortlist, interview, offer, accept.
• Share your port on the map so the right crew can find your voyage.

WHY YACHTLY
• Verified profiles and an identity-verification step build trust on both sides.
• A transparent matching score — never a black box.
• Real-time messaging so the conversation starts the moment there's a fit.
• Available in English, Spanish, French, and Italian.

PRIVACY & CONTROL
• You choose when to share your location.
• Export your data or delete your account at any time, in-app.

Find your crew. Find your voyage. The handshake, handled.
```

**App category:** Business (or Lifestyle)
**Tags:** jobs, marketplace, sailing, yachting, crew
**Contact email:** **[needs you]** a support email you monitor
**Privacy Policy URL:** `https://<your-vercel-domain>/legal/privacy` ✅ (page exists)
**Account deletion URL:** `https://<your-vercel-domain>/delete-account` ✅ (page exists)

### Graphic assets **[needs you / I can generate]**
- **App icon** 512×512 PNG — already have `assets/images/icon.png` (export at 512).
- **Feature graphic** 1024×500 PNG — required. (I can mock one with `/design-html`.)
- **Phone screenshots** — min 2, 1080×1920 or similar. Capture from the web build
  or an Android emulator: landing, owner dashboard, crew map, candidates,
  account/language. (I already captured most of these during QA in
  `.gstack/qa-reports/screenshots/`.)

---

## 4. Required Play Console questionnaires **[needs you to confirm answers]**

- **Data safety** — collects: email, name, profile info, approximate location
  (only when the user opts in), messages. Encrypted in transit. Users can request
  deletion (in-app + URL). (You started this form already.)
- **Content rating** (IARC questionnaire) — social/marketplace app, no mature
  content → expect **Everyone / PEGI 3**.
- **Target audience & content** — 18+. The app's age-gate already enforces "18 or
  older" at signup.
- **App access** — provide the reviewer demo logins (owner + crew) and a note;
  reviewers can't sign up without a real email. (Already prepared.)
- **Ads** — declare **No ads** (none in the app).
- **Government/financial/health** — No to all.

---

## 5. Submit

```bash
eas submit -p android            # uploads the AAB to Play (after `eas init`)
```
Or upload the `.aab` manually in Play Console → Release → Closed testing.

Order: **Internal testing** (smoke it on real devices) → **Closed testing**
(the 12-tester / 14-day gate) → **Production**.

---

## 6. After approval
- Wire payments (RevenueCat + Play Billing products) — currently stubbed.
- Turn **email confirmation ON** in cloud Supabase before real users sign up
  (it's off for testing).
- Restrict the production Google Maps key to your Vercel domain (HTTP referrer).
