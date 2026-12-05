/**
 * Creates the shared demo accounts on the LIVE project so developers can try
 * the app at the production URL. Safe to run more than once.
 *
 *   crew@demo.test   (CREW)   — filled-in profile, STCW, shared location
 *   owner@demo.test  (OWNER)  — "Demo —" company, boat and one OPEN test job
 *
 * Password for both: Passw0rd! (the same as the local demo; it is public in
 * this repo, so these accounts must never hold real data). No admin account is
 * created on purpose: admins can open every user's ID documents.
 *
 * Needs, in the environment (never commit them):
 *   SUPABASE_SERVICE_ROLE_KEY  live service-role key (Project Settings → API)
 * Optional:
 *   SUPABASE_URL               defaults to EXPO_PUBLIC_SUPABASE_URL in .env.production
 *
 * Writes go through the demo users' own sessions, so RLS and triggers apply as
 * in real use. The service role is only used to create/confirm the two logins
 * and to look up existing rows.
 */
import fs from 'node:fs';

import { createClient } from '@supabase/supabase-js';

const PW = 'Passw0rd!';
const DEMO = 'Demo —';

function fromEnvFile(key) {
  if (!fs.existsSync('.env.production')) return '';
  const line = fs
    .readFileSync('.env.production', 'utf8')
    .split(/\r?\n/)
    .find((l) => l.startsWith(key + '='));
  return line ? line.slice(key.length + 1).trim() : '';
}

const URL = process.env.SUPABASE_URL || fromEnvFile('EXPO_PUBLIC_SUPABASE_URL');
const ANON = process.env.SUPABASE_ANON_KEY || fromEnvFile('EXPO_PUBLIC_SUPABASE_ANON_KEY');
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!URL || !ANON || !SERVICE) {
  console.error('Missing SUPABASE_SERVICE_ROLE_KEY (or the URL / anon key in .env.production).');
  process.exit(1);
}

const opts = { auth: { autoRefreshToken: false, persistSession: false } };
const admin = createClient(URL, SERVICE, opts);

async function ensureUser(email, meta) {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: PW,
    email_confirm: true,
    user_metadata: meta,
  });
  if (!error) return { id: data.user.id, created: true };
  if (!/already|registered|exists/i.test(error.message)) throw error;
  for (let page = 1; page < 50; page++) {
    const { data: list, error: listErr } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (listErr) throw listErr;
    const found = list.users.find((u) => u.email === email);
    if (found) {
      // Keep the shared password working even if someone changed it.
      await admin.auth.admin.updateUserById(found.id, { password: PW, email_confirm: true });
      return { id: found.id, created: false };
    }
    if (list.users.length < 1000) break;
  }
  throw new Error(`${email} exists but could not be found`);
}

async function signIn(email) {
  const c = createClient(URL, ANON, opts);
  const { error } = await c.auth.signInWithPassword({ email, password: PW });
  if (error) throw new Error(`${email}: ${error.message}`);
  return c;
}

const must = (label, { data, error }) => {
  if (error) throw new Error(`${label}: ${error.message}`);
  return data;
};

async function main() {
  console.log(`Target: ${URL}`);
  const crewUser = await ensureUser('crew@demo.test', { role: 'CREW', name: 'Alex Rivera (Demo)' });
  const ownerUser = await ensureUser('owner@demo.test', { role: 'OWNER', name: 'Marina Hart (Demo)' });
  console.log(`crew@demo.test  ${crewUser.created ? 'created' : 'already existed (password reset)'}`);
  console.log(`owner@demo.test ${ownerUser.created ? 'created' : 'already existed (password reset)'}`);
  await new Promise((r) => setTimeout(r, 800)); // let the signup trigger create app rows

  const roles = must('read roles', await admin.from('users').select('id, role').in('id', [crewUser.id, ownerUser.id]));
  const roleOf = (id) => roles.find((r) => r.id === id)?.role;
  if (roleOf(crewUser.id) !== 'CREW' || roleOf(ownerUser.id) !== 'OWNER') {
    throw new Error(`Unexpected roles: ${JSON.stringify(roles)}. Not touching these accounts.`);
  }

  // --- Crew profile ---------------------------------------------------------
  const crew = await signIn('crew@demo.test');
  must(
    'crew profile',
    await crew
      .from('crew_profiles')
      .update({
        name: 'Alex Rivera (Demo)',
        bio: 'Demo account for testing Yachtly. Not a real crew member.',
        primary_role: 'Deckhand',
        experience_months: 24,
        languages: ['English', 'Spanish'],
        boat_types: ['motor'],
        boat_length_min: 30,
        boat_length_max: 90,
        min_day_rate: 180,
        availability_start: '2027-04-01',
        availability_end: '2027-10-31',
        homeport: 'Antibes, France',
      })
      .eq('user_id', crewUser.id),
  );
  const certs = must('read certs', await crew.from('certifications').select('id').eq('crew_user_id', crewUser.id));
  if (!certs.length) {
    must(
      'add STCW',
      await crew.from('certifications').insert({ crew_user_id: crewUser.id, type: 'STCW', expiry_date: '2029-12-31' }),
    );
  }
  must(
    'crew location',
    await crew.from('crew_locations').upsert({
      crew_user_id: crewUser.id,
      label: 'Antibes, France',
      country: 'France',
      lat: 43.5808,
      lng: 7.1251,
      share_with_owners: true,
    }),
  );

  // --- Owner company, boat, job ---------------------------------------------
  const owner = await signIn('owner@demo.test');
  const membership = must(
    'read membership',
    await admin.from('owner_org_members').select('org_id').eq('user_id', ownerUser.id).limit(1),
  );
  let orgId = membership[0]?.org_id;
  if (!orgId) {
    const org = must(
      'create company',
      await owner.rpc('create_owner_org', { p_name: `${DEMO} Blue Horizon Yachting`, p_type: 'owner' }),
    );
    orgId = org.id;
  }

  const vesselName = `${DEMO} MY Serenity`;
  let vessel = must(
    'read boat',
    await owner.from('vessels').select('id').eq('owner_org_id', orgId).eq('name', vesselName).maybeSingle(),
  );
  if (!vessel) {
    vessel = must(
      'add boat',
      await owner
        .from('vessels')
        .insert({ owner_org_id: orgId, name: vesselName, type: 'motor', length_m: 60, flag_state: 'Malta' })
        .select('id')
        .single(),
    );
  }

  const jobTitle = `${DEMO} Deckhand (test listing)`;
  let job = must(
    'read job',
    await owner.from('jobs').select('id').eq('owner_org_id', orgId).eq('title', jobTitle).maybeSingle(),
  );
  if (!job) {
    job = must(
      'post job',
      await owner
        .from('jobs')
        .insert({
          owner_org_id: orgId,
          vessel_id: vessel.id,
          title: jobTitle,
          role: 'Deckhand',
          description: 'This is a demo listing for testing Yachtly. It is not a real job; please do not apply expecting a reply.',
          contract_type: 'SEASONAL',
          start_date: '2027-05-01',
          duration_days: 120,
          requires_cert_types: ['STCW'],
          min_exp_months: 12,
          day_rate: 190,
          currency: 'EUR',
          status: 'OPEN',
        })
        .select('id')
        .single(),
    );
  }
  must(
    'job location',
    await owner.from('job_locations').upsert({
      job_id: job.id,
      label: 'Palma, Spain',
      country: 'Spain',
      lat: 39.5696,
      lng: 2.6502,
      source: 'owner-entry',
    }),
  );
  must(
    'boat position',
    await owner.from('vessel_positions').upsert({
      vessel_id: vessel.id,
      job_id: job.id,
      label: vesselName,
      lat: 39.45,
      lng: 2.7,
      speed_knots: 0,
      source: 'manual',
    }),
  );

  // --- Check both logins ------------------------------------------------------
  await signIn('crew@demo.test');
  await signIn('owner@demo.test');
  console.log('\nDONE. Both demo logins work on the live site (password: Passw0rd!).');
}

main().catch((e) => {
  console.error('FAILED:', e.message ?? e);
  process.exit(1);
});
