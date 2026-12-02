# Notifications, password reset and ID review — production setup

In-app notifications work as soon as the migration
`20261202000000_feature_gaps.sql` is pushed. Push, email, password-reset links
and ID review each need one-time setup in the hosted services. None of these
values go in the repo.

## 1. Password reset links

Supabase dashboard → **Authentication → URL Configuration**:

- **Site URL**: `https://yachtly-woad.vercel.app` (or your final domain)
- **Redirect URLs**: add
  - `https://yachtly-woad.vercel.app/reset-password`
  - `yachtly://reset-password` (opens the Android/iOS app)

The reset email is sent by Supabase Auth, so it needs working SMTP (Authentication → Emails → SMTP settings). Without custom SMTP, Supabase only sends a few emails per hour.

## 2. Push + email delivery

Each new notification asks the `notify` Edge Function to deliver it. It stays
off until both halves of a shared secret exist.

1. Generate a long random string (e.g. a password manager's 40-character generator). This is `NOTIFY_SECRET`.
2. Supabase dashboard → **SQL Editor**, run (with your values):
   ```sql
   select vault.create_secret('https://<project-ref>.supabase.co', 'project_url');
   select vault.create_secret('<NOTIFY_SECRET>', 'notify_secret');
   ```
3. Set the function secrets (terminal, logged in to the Supabase CLI):
   ```
   npx supabase secrets set NOTIFY_SECRET=<same value> APP_URL=https://yachtly-woad.vercel.app
   ```
4. Deploy: `npm run functions:deploy` (deploys `notify` without JWT checks, per `supabase/config.toml`; the function checks the shared secret instead).

### Email (optional)
Create an account at resend.com, verify your sending domain, create an API key, then:
```
npx supabase secrets set RESEND_API_KEY=<key> NOTIFY_FROM_EMAIL="Yachtly <notifications@yourdomain.com>"
```
Emails cover application updates and ID review, never chat messages. Users can turn them off in Account → Notification settings.

### Android push
Expo delivers to Android through Firebase Cloud Messaging:
1. Create a Firebase project, add an Android app with package `com.yachtly.app`, download `google-services.json`.
2. In Firebase → Project settings → Service accounts, generate a private key (JSON).
3. Run `npx eas credentials -p android` → *Google Service Account* → *Push Notifications (FCM V1)* and upload that JSON.
4. Add `"googleServicesFile": "./google-services.json"` under `expo.android` in `app.json` and build again. `google-services.json` holds no secrets, but keep the service-account key out of Git.

iOS push needs an Apple Developer account; EAS sets up the APNs key during `eas build -p ios`.

Push and document upload use new native modules, so they need a **new build**
(an over-the-air update to the existing 1.0.0 build is not enough).

## 3. ID review (admins)

Admins are granted with the service role only. Supabase dashboard → SQL Editor:
```sql
update public.users set role = 'ADMIN' where email = 'you@yourdomain.com';
```
Signing in as that account opens the **ID reviews** screen. Admins see uploaded
documents through 5-minute signed links; nobody else but the uploader can open them.
