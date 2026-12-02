// Supabase Edge Function: notify
//
// Delivers one notification row by push (Expo) and email (Resend).
// Called only by the database (trigger `dispatch_notification` via pg_net),
// never by the app. It is deployed without JWT verification, so it
// authenticates the caller with a shared secret instead: the `x-notify-secret`
// header must equal NOTIFY_SECRET. The secret lives in Supabase Vault (DB
// side) and in the function's secrets; it never ships in the app.
//
// Secrets (supabase secrets set ...):
//   NOTIFY_SECRET       required — same value as the Vault secret `notify_secret`
//   RESEND_API_KEY      optional — enables email
//   NOTIFY_FROM_EMAIL   optional — e.g. "Yachtly <notifications@yourdomain.com>"
//   APP_URL             optional — link in emails, e.g. https://yachtly-woad.vercel.app
//   EXPO_ACCESS_TOKEN   optional — only if "enhanced push security" is on in Expo
import { createClient } from 'jsr:@supabase/supabase-js@2';

import { isDigestKind, notificationText } from '../_shared/notification-text.ts';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** Constant-time string comparison. */
function safeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);

  const expected = Deno.env.get('NOTIFY_SECRET') ?? '';
  const given = req.headers.get('x-notify-secret') ?? '';
  if (!expected || !safeEqual(given, expected)) return json({ error: 'unauthorized' }, 401);

  try {
    const { id } = await req.json().catch(() => ({ id: null }));
    if (typeof id !== 'string') return json({ error: 'id required' }, 400);

    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: n } = await admin
      .from('notifications')
      .select('id, user_id, kind, params, link')
      .eq('id', id)
      .maybeSingle();
    if (!n) return json({ error: 'not found' }, 404);

    const [{ data: settings }, { data: tokens }, { data: user }] = await Promise.all([
      admin.from('notification_settings').select('push_enabled, email_enabled, locale').eq('user_id', n.user_id).maybeSingle(),
      admin.from('push_tokens').select('token').eq('user_id', n.user_id),
      admin.from('users').select('email').eq('id', n.user_id).maybeSingle(),
    ]);
    const pushOn = settings?.push_enabled ?? true;
    const emailOn = settings?.email_enabled ?? true;
    const text = notificationText(n.kind, n.params, settings?.locale);
    if (!text) return json({ skipped: 'unknown kind' });

    const result: Record<string, unknown> = {};

    // --- Push (Expo) ---
    if (pushOn && tokens?.length) {
      const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
      const expoToken = Deno.env.get('EXPO_ACCESS_TOKEN');
      if (expoToken) headers.Authorization = `Bearer ${expoToken}`;
      const messages = tokens.map((t) => ({
        to: t.token,
        title: text.title,
        body: text.body,
        sound: 'default',
        data: { link: n.link },
      }));
      const res = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers,
        body: JSON.stringify(messages),
      });
      const out = await res.json().catch(() => null);
      // Forget devices Expo says are gone.
      const tickets: { status: string; details?: { error?: string } }[] = out?.data ?? [];
      const dead = tickets
        .map((tk, i) => (tk.details?.error === 'DeviceNotRegistered' ? tokens[i].token : null))
        .filter((x): x is string => !!x);
      if (dead.length) await admin.from('push_tokens').delete().in('token', dead);
      result.push = { sent: tokens.length, removed: dead.length };
    }

    // --- Email (Resend) — not for chat messages, which would be too noisy ---
    const resendKey = Deno.env.get('RESEND_API_KEY');
    const from = Deno.env.get('NOTIFY_FROM_EMAIL');
    if (emailOn && resendKey && from && user?.email && isDigestKind(n.kind)) {
      const appUrl = (Deno.env.get('APP_URL') ?? '').replace(/\/$/, '');
      const href = appUrl && n.link ? `${appUrl}${n.link}` : appUrl;
      const html =
        `<p style="font-size:16px">${escapeHtml(text.body)}</p>` +
        (href ? `<p><a href="${escapeHtml(href)}">Open Yachtly</a></p>` : '') +
        '<p style="color:#64748b;font-size:12px">You can turn these emails off in Yachtly → Account → Notifications.</p>';
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: [user.email], subject: text.title, html, text: text.body }),
      });
      result.email = res.ok ? 'sent' : `failed ${res.status}`;
    }

    return json({ ok: true, ...result });
  } catch (e) {
    console.error('notify failed', e);
    return json({ error: 'internal error' }, 500);
  }
});
