/**
 * Security regression suite — attacks a real (LOCAL) Supabase stack through the
 * same public API a malicious client would use (anon key + their own JWT).
 *
 * Each test is one attack from the 2026-11 audit (S1–S8, docs/strategy/…).
 * Run: npx supabase start && npm run test:security
 *
 * Local-only well-known keys; never point this at a cloud project.
 */
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';

import { createClient } from '@supabase/supabase-js';

const URL = process.env.SUPABASE_TEST_URL ?? 'http://127.0.0.1:54321';
if (!/^https?:\/\/(127\.0\.0\.1|localhost)/.test(URL)) {
  throw new Error('Security tests must only run against a LOCAL Supabase stack');
}
const ANON =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const SERVICE =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';

const opts = { auth: { autoRefreshToken: false, persistSession: false } };
const admin = createClient(URL, SERVICE, opts);
const PW = 'Sec-Passw0rd!';
const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
let n = 0;
const email = (tag) => `yachtly.sec.${tag}.${stamp}.${n++}@gmail.com`;

/** Sign up through the public API exactly as the app (or an attacker) would. */
async function signUp(tag, metadata) {
  const c = createClient(URL, ANON, opts);
  const { data, error } = await c.auth.signUp({ email: email(tag), password: PW, options: { data: metadata } });
  if (error) throw error;
  assert.ok(data.session, 'local stack must have email confirmation disabled');
  return { client: c, id: data.user.id };
}

describe('S1 — role cannot be self-assigned at sign-up', () => {
  test('signing up with role ADMIN does not create an admin', async () => {
    const { client, id } = await signUp('s1', { role: 'ADMIN', name: 'Mallory' });
    const { data } = await client.from('users').select('role').eq('id', id).single();
    assert.notEqual(data.role, 'ADMIN');
  });
});

describe('S2 — users cannot change their own role or status', () => {
  test('a crew member cannot promote themselves to OWNER', async () => {
    const { client, id } = await signUp('s2', { role: 'CREW', name: 'Mallory' });
    await client.from('users').update({ role: 'OWNER', status: 'verified' }).eq('id', id);
    const { data } = await admin.from('users').select('role, status').eq('id', id).single();
    assert.equal(data.role, 'CREW');
    assert.equal(data.status, 'active');
  });
});

describe('S3 — crew cannot verify their own certificates', () => {
  test('inserting or updating a certificate as verified is ignored', async () => {
    const { client, id } = await signUp('s3', { role: 'CREW', name: 'Mallory' });
    const { data: ins } = await client
      .from('certifications')
      .insert({ crew_user_id: id, type: 'STCW', verified: true })
      .select('id')
      .single();
    await client.from('certifications').update({ verified: true }).eq('id', ins.id);
    const { data } = await admin.from('certifications').select('verified').eq('id', ins.id).single();
    assert.equal(data.verified, false);
  });

  test('editing a verified certificate drops its verification', async () => {
    const { client, id } = await signUp('s3b', { role: 'CREW', name: 'Alex' });
    const { data: ins } = await client
      .from('certifications')
      .insert({ crew_user_id: id, type: 'ENG1', expiry_date: '2026-01-01' })
      .select('id')
      .single();
    await admin.from('certifications').update({ verified: true }).eq('id', ins.id);
    await client.from('certifications').update({ expiry_date: '2030-01-01' }).eq('id', ins.id);
    const { data } = await admin.from('certifications').select('verified, expiry_date').eq('id', ins.id).single();
    assert.equal(data.expiry_date, '2030-01-01');
    assert.equal(data.verified, false);
  });
});

describe('S4 — users cannot approve their own identity verification', () => {
  test('submitting or editing a verification never makes it verified', async () => {
    const { client, id } = await signUp('s4', { role: 'CREW', name: 'Mallory' });
    await client
      .from('verifications')
      .upsert({ user_id: id, doc_path: `${id}/id.jpg`, kyc_status: 'verified', reviewed_by: 'me' }, { onConflict: 'user_id' });
    await client.from('verifications').update({ kyc_status: 'verified' }).eq('user_id', id);
    const { data } = await admin.from('verifications').select('kyc_status, reviewed_by').eq('user_id', id).single();
    assert.equal(data.kyc_status, 'pending');
    assert.equal(data.reviewed_by, null);
  });
});

/** An owner with an org and one OPEN job, created through the public API. */
async function ownerWithOpenJob(tag) {
  const owner = await signUp(tag, { role: 'OWNER', name: 'Captain' });
  const { data: org, error: orgErr } = await owner.client.rpc('create_owner_org', { p_name: `Org ${tag}` });
  if (orgErr) throw orgErr;
  const { data: job, error } = await owner.client
    .from('jobs')
    .insert({ owner_org_id: org.id, title: 'Deckhand', role: 'Deckhand', start_date: '2027-04-01', status: 'OPEN' })
    .select('id')
    .single();
  if (error) throw error;
  return { ...owner, orgId: org.id, jobId: job.id };
}

async function applicationStatus(appId) {
  const { data } = await admin.from('applications').select('status').eq('id', appId).single();
  return data.status;
}

describe('S7 — application status follows the hiring pipeline', () => {
  let owner;
  before(async () => {
    owner = await ownerWithOpenJob('s7owner');
  });

  test('a crew member cannot apply straight into OFFER', async () => {
    const crew = await signUp('s7a', { role: 'CREW', name: 'Mallory' });
    const { data } = await crew.client
      .from('applications')
      .insert({ job_id: owner.jobId, crew_user_id: crew.id, status: 'OFFER' })
      .select('id')
      .maybeSingle();
    if (data) assert.equal(await applicationStatus(data.id), 'APPLIED');
  });

  test('a crew member cannot edit their application status directly', async () => {
    const crew = await signUp('s7b', { role: 'CREW', name: 'Mallory' });
    const { data: app } = await crew.client
      .from('applications')
      .insert({ job_id: owner.jobId, crew_user_id: crew.id })
      .select('id')
      .single();
    await crew.client.from('applications').update({ status: 'ACCEPTED' }).eq('id', app.id);
    assert.equal(await applicationStatus(app.id), 'APPLIED');
  });

  test('a crew member can withdraw their own application', async () => {
    const crew = await signUp('s7c', { role: 'CREW', name: 'Alex' });
    const { data: app } = await crew.client
      .from('applications')
      .insert({ job_id: owner.jobId, crew_user_id: crew.id })
      .select('id')
      .single();
    const { error } = await crew.client.rpc('transition_application', { p_application: app.id, p_status: 'WITHDRAWN' });
    assert.equal(error, null);
    assert.equal(await applicationStatus(app.id), 'WITHDRAWN');
  });

  test('the hiring org moves an application one step at a time', async () => {
    const crew = await signUp('s7d', { role: 'CREW', name: 'Alex' });
    const { data: app } = await crew.client
      .from('applications')
      .insert({ job_id: owner.jobId, crew_user_id: crew.id })
      .select('id')
      .single();
    const skip = await owner.client.rpc('transition_application', { p_application: app.id, p_status: 'ACCEPTED' });
    assert.ok(skip.error, 'skipping straight to ACCEPTED must be refused');
    const step = await owner.client.rpc('transition_application', { p_application: app.id, p_status: 'SHORTLISTED' });
    assert.equal(step.error, null);
    assert.equal(await applicationStatus(app.id), 'SHORTLISTED');
  });

  test('another org cannot move someone else’s applicant', async () => {
    const crew = await signUp('s7e', { role: 'CREW', name: 'Alex' });
    const rival = await ownerWithOpenJob('s7rival');
    const { data: app } = await crew.client
      .from('applications')
      .insert({ job_id: owner.jobId, crew_user_id: crew.id })
      .select('id')
      .single();
    const res = await rival.client.rpc('transition_application', { p_application: app.id, p_status: 'REJECTED' });
    assert.ok(res.error);
    assert.equal(await applicationStatus(app.id), 'APPLIED');
  });
});

const threadOf = (a, b) => [a, b].sort().join('_');
const send = (from, toId, body, thread = threadOf(from.id, toId)) =>
  from.client.from('messages').insert({ thread_id: thread, sender_id: from.id, receiver_id: toId, body });

describe('S6 — messaging requires a hiring relationship', () => {
  let owner;
  let applicant;
  before(async () => {
    owner = await ownerWithOpenJob('s6owner');
    applicant = await signUp('s6crew', { role: 'CREW', name: 'Alex' });
    const { error } = await applicant.client
      .from('applications')
      .insert({ job_id: owner.jobId, crew_user_id: applicant.id });
    if (error) throw error;
  });

  test('an applicant and the hiring owner can message each other', async () => {
    assert.equal((await send(applicant, owner.id, 'Hello captain')).error, null);
    assert.equal((await send(owner, applicant.id, 'Hi Alex')).error, null);
  });

  test('a stranger cannot message a crew member', async () => {
    const stranger = await signUp('s6stranger', { role: 'OWNER', name: 'Spammer' });
    assert.ok((await send(stranger, applicant.id, 'Buy my course')).error);
  });

  test('a crew member cannot message an unrelated user', async () => {
    const crew = await signUp('s6other', { role: 'CREW', name: 'Mallory' });
    assert.ok((await send(crew, owner.id, 'Hire me')).error);
  });

  test('a message cannot be injected into another pair’s thread', async () => {
    const other = await signUp('s6third', { role: 'CREW', name: 'Sam' });
    const res = await send(applicant, owner.id, 'spoof', threadOf(other.id, owner.id));
    assert.ok(res.error);
  });

  test('the receiver can mark a message read but not rewrite it', async () => {
    const { data: msg } = await send(applicant, owner.id, 'original').select('id').single();
    await owner.client.from('messages').update({ body: 'tampered', read_at: new Date().toISOString() }).eq('id', msg.id);
    await owner.client.from('messages').update({ read_at: new Date().toISOString() }).eq('id', msg.id);
    const { data } = await admin.from('messages').select('body, read_at').eq('id', msg.id).single();
    assert.equal(data.body, 'original');
    assert.ok(data.read_at);
  });
});

/** Call the match Edge Function as `who` (a signed-up user) or anonymously. */
async function callMatch(who, body) {
  let token = ANON;
  if (who) token = (await who.client.auth.getSession()).data.session.access_token;
  const res = await fetch(`${URL}/functions/v1/match-crew-to-job`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, apikey: ANON, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe('S5 — match function only answers authorised callers', () => {
  let owner;
  let applicant;
  let bystander;
  before(async () => {
    owner = await ownerWithOpenJob('s5owner');
    applicant = await signUp('s5app', { role: 'CREW', name: 'Applicant Alex' });
    bystander = await signUp('s5by', { role: 'CREW', name: 'Bystander Bo' });
    await applicant.client.from('applications').insert({ job_id: owner.jobId, crew_user_id: applicant.id });
  });

  test('an anonymous caller is refused', async () => {
    const res = await callMatch(null, { job_id: owner.jobId });
    assert.equal(res.status, 401);
  });

  test('a crew member cannot list candidates for a job', async () => {
    const res = await callMatch(bystander, { job_id: owner.jobId });
    assert.equal(res.status, 403);
  });

  test('another org cannot list candidates for a job it does not own', async () => {
    const rival = await ownerWithOpenJob('s5rival');
    const res = await callMatch(rival, { job_id: owner.jobId });
    assert.equal(res.status, 403);
  });

  test('the hiring org sees its applicants only, not the whole crew database', async () => {
    const res = await callMatch(owner, { job_id: owner.jobId });
    assert.equal(res.status, 200);
    const ids = res.json.candidates.map((c) => c.crew_user_id);
    assert.deepEqual(ids, [applicant.id]);
  });

  test('a crew member can only rank jobs for themselves', async () => {
    assert.equal((await callMatch(bystander, { crew_user_id: applicant.id })).status, 403);
    const own = await callMatch(bystander, { crew_user_id: bystander.id });
    assert.equal(own.status, 200);
    assert.ok(Array.isArray(own.json.jobs));
  });
});

describe('Org and location hardening', () => {
  test('a crew account cannot create an employer organisation', async () => {
    const crew = await signUp('orgcrew', { role: 'CREW', name: 'Mallory' });
    const { error } = await crew.client.rpc('create_owner_org', { p_name: 'Fake Yacht Co' });
    assert.ok(error);
  });

  test('exact crew coordinates are coarsened to a ~11 km grid when stored', async () => {
    const crew = await signUp('loc', { role: 'CREW', name: 'Alex' });
    await crew.client
      .from('crew_locations')
      .upsert({ crew_user_id: crew.id, label: 'Antibes', lat: 43.58123, lng: 7.12519, share_with_owners: true });
    const { data } = await admin.from('crew_locations').select('lat, lng').eq('crew_user_id', crew.id).single();
    assert.equal(data.lat, 43.6);
    assert.equal(data.lng, 7.1);
  });
});

describe('GDPR — account export and erasure', () => {
  const callAccount = async (who, action) => {
    const token = (await who.client.auth.getSession()).data.session.access_token;
    const res = await fetch(`${URL}/functions/v1/account`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, apikey: ANON, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    return { status: res.status, json: await res.json().catch(() => null) };
  };

  test('export includes the user’s messages and stored documents', async () => {
    const crew = await signUp('gdprx', { role: 'CREW', name: 'Alex' });
    await crew.client.storage.from('id-docs').upload(`${crew.id}/passport.jpg`, new Blob(['x']), { contentType: 'image/jpeg' });
    const res = await callAccount(crew, 'export');
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.json.messages));
    assert.deepEqual(res.json.stored_documents['id-docs'], [`${crew.id}/passport.jpg`]);
  });

  test('deleting an account also deletes the user’s stored documents', async () => {
    const crew = await signUp('gdprd', { role: 'CREW', name: 'Alex' });
    const up = await crew.client.storage
      .from('id-docs')
      .upload(`${crew.id}/passport.jpg`, new Blob(['x']), { contentType: 'image/jpeg' });
    assert.equal(up.error, null);
    const res = await callAccount(crew, 'delete');
    assert.equal(res.status, 200);
    const { data: left } = await admin.storage.from('id-docs').list(crew.id);
    assert.equal(left.length, 0);
  });
});
