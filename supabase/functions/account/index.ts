// Supabase Edge Function: account (#12 GDPR)
//
// POST { action: 'export' } -> all data we hold about the authenticated user.
// POST { action: 'delete' } -> permanently delete the user (cascades all rows).
//
// The caller is identified from their JWT; privileged reads/deletes run with
// the service role but are always scoped to that user id.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const authHeader = req.headers.get('Authorization') ?? '';

    // Identify the caller from their JWT.
    const userClient = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return json({ error: 'unauthorized' }, 401);
    const uid = user.id;

    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    // The request must say what it wants. Anything else (a typo, an empty or
    // unreadable body) is refused rather than treated as an export.
    const { action } = await req.json().catch(() => ({ action: null }));
    if (action !== 'export' && action !== 'delete') {
      return json({ error: 'action must be "export" or "delete"' }, 400);
    }

    // Private files live under `<uid>/` in these buckets.
    const PRIVATE_BUCKETS = ['id-docs', 'crew-cvs'];
    // Every file under the user's folder, page by page and including any
    // sub-folders. Throws if a listing fails, so a deletion never reports
    // success while files are left behind.
    const PAGE = 100;
    const listOwnFiles = async (bucket: string, prefix = uid): Promise<string[]> => {
      const paths: string[] = [];
      for (let offset = 0; ; offset += PAGE) {
        const { data, error } = await admin.storage
          .from(bucket)
          .list(prefix, { limit: PAGE, offset, sortBy: { column: 'name', order: 'asc' } });
        if (error) throw new Error(`could not list ${bucket}: ${error.message}`);
        for (const f of data ?? []) {
          // Folders come back without an id.
          if (f.id === null) paths.push(...(await listOwnFiles(bucket, `${prefix}/${f.name}`)));
          else paths.push(`${prefix}/${f.name}`);
        }
        if (!data || data.length < PAGE) return paths;
      }
    };

    if (action === 'delete') {
      // Remove stored documents first: deleting the auth user cascades table
      // rows but NOT storage objects (GDPR erasure must cover both).
      for (const bucket of PRIVATE_BUCKETS) {
        let paths: string[];
        try {
          paths = await listOwnFiles(bucket);
        } catch (e) {
          console.error('account delete: listing failed', e);
          return json({ error: 'could not delete stored documents' }, 500);
        }
        // Remove in batches; one request can't carry an unlimited list.
        for (let i = 0; i < paths.length; i += PAGE) {
          const { error: rmErr } = await admin.storage.from(bucket).remove(paths.slice(i, i + PAGE));
          if (rmErr) return json({ error: 'could not delete stored documents' }, 500);
        }
      }
      const { error } = await admin.auth.admin.deleteUser(uid);
      if (error) return json({ error: 'could not delete account' }, 500);
      return json({ deleted: true });
    }

    // export (default)
    const [
      appUser,
      crew,
      certs,
      applications,
      memberships,
      verifications,
      subscriptions,
      messages,
      crewLocation,
      availability,
      support,
      paymentPrefs,
      notifications,
      notificationSettings,
      pushTokens,
      blocks,
      reports,
    ] = await Promise.all([
      admin.from('users').select('*').eq('id', uid).maybeSingle(),
      admin.from('crew_profiles').select('*').eq('user_id', uid).maybeSingle(),
      admin.from('certifications').select('*').eq('crew_user_id', uid),
      admin.from('applications').select('*').eq('crew_user_id', uid),
      admin.from('owner_org_members').select('org_id, role').eq('user_id', uid),
      admin.from('verifications').select('*').eq('user_id', uid),
      admin.from('subscriptions').select('*').eq('user_id', uid),
      admin.from('messages').select('*').or(`sender_id.eq.${uid},receiver_id.eq.${uid}`),
      admin.from('crew_locations').select('*').eq('crew_user_id', uid).maybeSingle(),
      admin.from('availability').select('*').eq('crew_user_id', uid),
      admin.from('support_messages').select('*').eq('user_id', uid),
      admin.from('payment_preferences').select('*').eq('user_id', uid).maybeSingle(),
      admin.from('notifications').select('*').eq('user_id', uid),
      admin.from('notification_settings').select('*').eq('user_id', uid).maybeSingle(),
      admin.from('push_tokens').select('platform, updated_at').eq('user_id', uid),
      admin.from('user_blocks').select('blocked_id, created_at').eq('blocker_id', uid),
      // Reports this user made. Reports about them stay with Yachtly's safety
      // review and are not shown, so reporters are not exposed.
      admin.from('user_reports').select('reported_id, reason, details, status, created_at').eq('reporter_id', uid),
    ]);
    const storedDocuments: Record<string, string[]> = {};
    for (const bucket of PRIVATE_BUCKETS) storedDocuments[bucket] = await listOwnFiles(bucket);

    const orgIds = (memberships.data ?? []).map((m) => m.org_id);
    let orgs: unknown[] = [];
    let jobs: unknown[] = [];
    if (orgIds.length) {
      const [{ data: o }, { data: j }] = await Promise.all([
        admin.from('owner_orgs').select('*').in('id', orgIds),
        admin.from('jobs').select('*').in('owner_org_id', orgIds),
      ]);
      orgs = o ?? [];
      jobs = j ?? [];
    }

    return json({
      exported_at: new Date().toISOString(),
      account: { id: uid, email: user.email },
      user: appUser.data,
      crew_profile: crew.data,
      certifications: certs.data ?? [],
      applications: applications.data ?? [],
      memberships: memberships.data ?? [],
      orgs,
      jobs,
      verifications: verifications.data ?? [],
      subscriptions: subscriptions.data ?? [],
      messages: messages.data ?? [],
      crew_location: crewLocation.data,
      availability: availability.data ?? [],
      support_messages: support.data ?? [],
      payment_preferences: paymentPrefs.data,
      notifications: notifications.data ?? [],
      notification_settings: notificationSettings.data,
      push_devices: pushTokens.data ?? [],
      blocked_users: blocks.data ?? [],
      reports_made: reports.data ?? [],
      stored_documents: storedDocuments,
    });
  } catch (e) {
    console.error('account function failed', e);
    return json({ error: 'internal error' }, 500);
  }
});
