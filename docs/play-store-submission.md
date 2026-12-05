# Google Play — closed testing and release runbook (Yachtly)

The Android app is built with **EAS** (Expo's cloud build service) from this
repo and published to the Play Console app with package **`com.yachtly.app`**.
Items marked **[you]** need your Google / Expo accounts; nothing here should
ever require committing a secret.

---

## 0. Current state

| Item | State |
|---|---|
| `app.json` | name **Yachtly**, package **`com.yachtly.app`**, version **1.0.0**, EAS project `ad14fb99-…` (slug `yachtly`) owned by Expo account **`yachtly-team`** (relinked 2026-12-02 from the old `miyagi420` project) |
| `eas.json` build `production` | Android App Bundle (AAB), points at the **current** Supabase project `davabttyicjapeclbixu`, version code auto-incremented by EAS (`appVersionSource: remote`) |
| `eas.json` submit `production` | Play **closed testing** track (`alpha`), uploaded as a **draft** release |
| `eas.json` submit `internal` | Play **internal testing** track, uploaded as a **draft** release |
| Maps | Not used on Android (chart view); no Android Maps key needed |
| EAS Update | `expo-updates` installed; builds on channel `production` (Play) or `preview`; `runtimeVersion` follows the app `version` |

### Shipping a fix without a new store build (EAS Update)

JavaScript-only fixes (screens, copy, logic) can go straight to installed apps:

```bash
npx eas-cli update --channel production --message "Fix ..."
```

Testers get it the next time they open the app twice (download, then apply).
Anything native (new package with native code, `app.json` permissions or
plugins, Expo SDK upgrade) needs a new `eas build` **and** a bump of
`version` in `app.json`, because `runtimeVersion` follows that version: an
update only reaches builds with the same runtime version.

> ⚠️ **Any Android build made before 30 Nov 2026 points at the old, deleted
> Supabase project** (`evkkaxqshyrfguhjqfpc`). It cannot sign anyone in. If such a
> build is on a Play testing track, replace it with a new build (steps 2–4)
> before inviting testers.

---

## 1. Check the Play Console app matches this repo [you]

In Play Console, open the Yachtly app and note three things:

1. **Package name** (under the app name). Must be `com.yachtly.app`. If it is
   different, change `android.package` in `app.json` to match. A package name
   can never be changed in Play.
2. **Upload key** — *Test and release → App integrity → App signing* → "Upload
   key certificate" **SHA-1**. Compare with EAS:
   ```bash
   npx eas-cli login                       # Expo user yachtly.app (owner of yachtly-team)
   npx eas-cli credentials -p android      # production → shows keystore SHA-1
   ```
   - **No build in Play yet:** the first upload sets the upload key (Play App
     Signing), so there is nothing to compare. EAS creates the keystore on the
     first `eas build` (answer **yes** when it offers to generate one).
   - Same SHA-1: nothing to do.
   - Different (the earlier upload was signed with another key): either use
     that original keystore in EAS (`credentials` → upload keystore), or in Play
     Console *App integrity → Request upload key reset* and give Google the EAS
     key's certificate. Without this, Play rejects every new upload.
3. **Highest version code** — *App bundle explorer*. The new build needs a
   higher number. If EAS's counter is behind:
   ```bash
   npx eas-cli build:version:set -p android   # enter a number above Play's
   ```

---

## 2. Build the release AAB

```bash
npm run build:android:release     # = eas build -p android --profile production
```

EAS builds in the cloud (roughly 15–30 min on the free queue) and signs the AAB
with the keystore it manages. Keep that keystore safe: losing the upload key
means you need Google's help to update the app.

---

## 3. Upload it to a testing track

**Option A — manual (simplest, no extra setup):** download the `.aab` from the
EAS build page, then in Play Console *Test and release → Testing → Closed
testing → (your track) → Create new release* → upload → add release notes →
*Review release* → *Start rollout*.

**Option B — `eas submit` (repeatable):**

1. **[you]** Create a Google service account for uploads, following
   <https://docs.expo.dev/submit/android/> ("Google Service Account"): create it
   in Google Cloud, download its **JSON key**, and invite it in Play Console
   *Users and permissions* with release permissions for Yachtly.
2. **[you]** Give the key to EAS, not to git:
   `npx eas-cli credentials -p android` → *Google Service Account* → upload the
   JSON. Then delete the local copy (the repo's `.gitignore` also blocks
   `*service-account*.json` and `google-play*.json`).
3. Upload the latest build:
   ```bash
   npm run submit:android:closed      # closed testing (track "alpha"), as a draft
   npm run submit:android:internal    # or: internal testing, as a draft
   ```
4. **[you]** In Play Console open the draft release and *Start rollout*. Drafts
   are deliberate: nothing reaches testers until you press the button.

Play's first upload for a brand-new app must be manual; after that, `eas submit`
works.

---

## 4. Invite the testers [you]

- *Closed testing → (track) → Testers*: add the testers' **Google account
  emails** (or a Google Group), save, then copy the **opt-in link** and send it.
  Each tester opens the link on their Android phone, accepts, then installs
  Yachtly from the Play Store.
- Internal testing (up to 100 people, no Google review, available in minutes) is
  the fastest way to check a build yourself before the closed track.
- iPhone users can't use Play testing; send them the web app:
  <https://yachtly-woad.vercel.app>.

### ⚠️ The 12-tester / 14-day rule

New **personal** developer accounts need a closed test with **at least 12
testers opted in for 14 days in a row** before Google allows production. With 15
testers you have a small buffer; ask them to stay opted in and actually open the
app during those 14 days. Google also asks questions about the test when you
apply for production access.

---

## 5. Before testers sign up [you]

Testers create real accounts, so the backend must be ready:

- **Sign-up emails.** Email confirmation is **on** in Supabase. Supabase's
  built-in mailer only sends a few emails per hour, so either set up SMTP
  (*Authentication → Emails → SMTP settings*, e.g. Resend) or, for the test
  period only, turn *Confirm email* off.
- **Site URL / redirect URLs** (*Authentication → URL Configuration*): set Site
  URL to `https://yachtly-woad.vercel.app` so confirmation and password-reset
  links don't point at `localhost`.
- **App access for Google's reviewers** (*App content → App access*): give a demo
  employer and a demo crew login that work on the production backend.

---

## 6. Store listing (closed testing shows it to testers)

Keep claims accurate: Yachtly is self-service hiring software, not an agency
(see `docs/adr/0002-employer-paid-self-service.md`). Don't claim crew are
"vetted" or "verified" by Yachtly (no one reviews ID documents yet), and don't
describe the map as live vessel tracking.

**App name (30 max):** `Yachtly`

**Short description (80 max):**
```
Find yacht crew jobs or run your own crew hiring, free for crew.
```

**Full description:**
```
Yachtly helps yacht employers and crew find each other, without a recruitment agency in the middle.

FOR CREW (always free)
• Build a structured profile: roles, sea time, certificates (STCW and more), languages and availability.
• Browse open jobs on a map or as a list and filter to roles that fit you.
• Apply in one tap and follow each application from Applied to Offer.
• Message employers about jobs you've applied to.

FOR CAPTAINS, OWNERS AND MANAGEMENT COMPANIES
• Post a job in minutes: position, start date, experience, rate and required certificates.
• Review applicants with a transparent match score and the reasons behind it.
• Move applicants through a clear pipeline: shortlist, interview, offer.

PRIVACY
• Locations are shown only as an approximate area, and sharing yours is optional.
• Export your data or delete your account at any time.

Available in English, Spanish, French and Italian.
```

**Category:** Business · **Contact email:** **[you]** a monitored support address
**Privacy policy URL:** `https://yachtly-woad.vercel.app/legal/privacy`
**Account deletion URL:** `https://yachtly-woad.vercel.app/delete-account`

**Graphics:** icon 512×512 (from `assets/images/icon.png`), feature graphic
1024×500 (required), at least 2 phone screenshots (see `docs/store-assets/`).

---

## 7. Play Console questionnaires [you]

- **Data safety:** collects email, name, profile and certificate info, optional
  approximate location, messages, optional ID documents. Encrypted in transit.
  Users can delete their account in-app and via the deletion URL.
- **Content rating:** no mature content; expect Everyone / PEGI 3.
- **Target audience:** 18+ (sign-up requires confirming 18 or older).
- **Ads:** none. **Government / financial / health apps:** no.

---

## 8. Production (after the 14-day closed test)

Apply for production access in Play Console, then promote the tested release or
build a new one and submit with track `production` (add a submit profile when
you get there). Employer billing isn't built yet; if it is ever sold inside the
Android app, Google Play Billing rules apply.
