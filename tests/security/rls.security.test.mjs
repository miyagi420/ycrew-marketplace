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
import { after, before, describe, test } from 'node:test';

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

describe('Match function with more rows than one request can carry', () => {
  // Over ~230 ids in one URL the gateway answers 414; over 1000 rows the API cuts the answer.
  const APPLICANTS = 240;
  const OPEN_JOBS = 1010;
  let owner;
  const crewIds = [];

  const inserted = async (table, rows) => {
    const { data, error } = await admin.from(table).insert(rows).select('id');
    assert.equal(error, null);
    return data.map((r) => r.id);
  };
  /** Run `work` on every item, ten at a time (auth has no bulk endpoint). */
  const tenAtATime = async (items, work) => {
    const out = [];
    for (let i = 0; i < items.length; i += 10) out.push(...(await Promise.all(items.slice(i, i + 10).map(work))));
    return out;
  };

  before(async () => {
    owner = await ownerWithOpenJob('bulkowner');
    await tenAtATime(Array.from({ length: APPLICANTS }), async (_, i) => {
      const { data, error } = await admin.auth.admin.createUser({
        email: email('bulkcrew'),
        password: PW,
        email_confirm: true,
        user_metadata: { role: 'CREW', name: `Applicant ${i}` },
      });
      assert.equal(error, null);
      crewIds.push(data.user.id);
    });
    await inserted('applications', crewIds.map((id) => ({ job_id: owner.jobId, crew_user_id: id })));
  });

  // These rows are many, so unlike the other tests this one cleans up. The
  // company, its vessels and its jobs go with its only member.
  after(async () => {
    const results = await tenAtATime([...crewIds, owner?.id].filter(Boolean), (id) => admin.auth.admin.deleteUser(id));
    assert.deepEqual(results.filter((r) => r.error), []);
  });

  test('the hiring org sees every applicant of a popular job', async () => {
    const res = await callMatch(owner, { job_id: owner.jobId });
    assert.equal(res.status, 200);
    assert.deepEqual(res.json.candidates.map((c) => c.crew_user_id).sort(), [...crewIds].sort());
    const scores = res.json.candidates.map((c) => c.score);
    assert.deepEqual(scores, [...scores].sort((a, b) => b - a));
    const { count } = await admin.from('matches').select('*', { count: 'exact', head: true }).eq('job_id', owner.jobId);
    assert.equal(count, APPLICANTS);
  });

  test('nobody else can list the applicants of a popular job', async () => {
    const rival = await ownerWithOpenJob('bulkrival');
    const bystander = await signUp('bulkby', { role: 'CREW', name: 'Bystander Bo' });
    for (const other of [rival, bystander]) {
      const res = await callMatch(other, { job_id: owner.jobId });
      assert.equal(res.status, 403);
      assert.deepEqual(res.json, { error: 'forbidden' });
    }
  });

  test('crew get every open job, each scored with its own vessel', async () => {
    const crew = await signUp('bulkjobs', { role: 'CREW', name: 'Alex' });
    const { error } = await crew.client.from('crew_profiles').update({ boat_types: ['Ketch'] }).eq('user_id', crew.id);
    assert.equal(error, null);
    const vesselIds = await inserted(
      'vessels',
      Array.from({ length: APPLICANTS }, (_, i) => ({ owner_org_id: owner.orgId, name: `Bulk ${i}`, type: 'Ketch' })),
    );
    const jobIds = [];
    for (let i = 0; i < OPEN_JOBS; i += 505) {
      jobIds.push(
        ...(await inserted(
          'jobs',
          Array.from({ length: 505 }, (_, k) => ({
            owner_org_id: owner.orgId,
            vessel_id: vesselIds[i + k] ?? null,
            title: 'Deckhand',
            role: 'Deckhand',
            start_date: '2027-04-01',
            status: 'OPEN',
          })),
        )),
      );
    }

    const res = await callMatch(crew, { crew_user_id: crew.id });
    assert.equal(res.status, 200);
    const returned = res.json.jobs.map((j) => j.job_id);
    assert.equal(new Set(returned).size, returned.length);
    const mine = new Set(jobIds);
    const ranked = res.json.jobs.filter((j) => mine.has(j.job_id));
    assert.equal(ranked.length, OPEN_JOBS);
    const onKetch = ranked.filter((j) => j.reasons.includes('Experience on similar vessel type'));
    assert.equal(onKetch.length, vesselIds.length);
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
    await crew.client.storage.from('id-docs').upload(`${crew.id}/passport.jpg`, new Blob(['x'], { type: 'image/jpeg' }), { contentType: 'image/jpeg' });
    const res = await callAccount(crew, 'export');
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.json.messages));
    assert.deepEqual(res.json.stored_documents['id-docs'], [`${crew.id}/passport.jpg`]);
  });

  test('an unknown or missing request is refused, not treated as an export', async () => {
    const crew = await signUp('gdpru', { role: 'CREW', name: 'Alex' });
    const typo = await callAccount(crew, 'exprot');
    assert.equal(typo.status, 400);
    assert.equal(typo.json.user, undefined);
    const token = (await crew.client.auth.getSession()).data.session.access_token;
    const headers = { Authorization: `Bearer ${token}`, apikey: ANON };
    const empty = await fetch(`${URL}/functions/v1/account`, { method: 'POST', headers });
    assert.equal(empty.status, 400);
    await empty.body?.cancel();
    const get = await fetch(`${URL}/functions/v1/account`, { method: 'GET', headers });
    assert.equal(get.status, 405);
    await get.body?.cancel();
    // The account is untouched.
    assert.equal((await callAccount(crew, 'export')).status, 200);
  });

  test('deleting an account also deletes the user’s stored documents', async () => {
    const crew = await signUp('gdprd', { role: 'CREW', name: 'Alex' });
    const up = await crew.client.storage
      .from('id-docs')
      .upload(`${crew.id}/passport.jpg`, new Blob(['x'], { type: 'image/jpeg' }), { contentType: 'image/jpeg' });
    assert.equal(up.error, null);
    const cv = await crew.client.storage
      .from('crew-cvs')
      .upload(`${crew.id}/cv.pdf`, new Blob(['%PDF-1.4'], { type: 'application/pdf' }), { contentType: 'application/pdf' });
    assert.equal(cv.error, null);
    const res = await callAccount(crew, 'delete');
    assert.equal(res.status, 200);
    const { data: left } = await admin.storage.from('id-docs').list(crew.id);
    assert.equal(left.length, 0);
    const { data: leftCv } = await admin.storage.from('crew-cvs').list(crew.id);
    assert.equal(leftCv.length, 0);
  });

  test('deleting an account removes every file, however many and in sub-folders', async () => {
    const crew = await signUp('gdprm', { role: 'CREW', name: 'Many' });
    // More than one page of files, plus one in a sub-folder.
    const names = Array.from({ length: 230 }, (_, i) => `${crew.id}/doc-${String(i).padStart(3, '0')}.jpg`);
    names.push(`${crew.id}/old/scan.jpg`);
    for (let i = 0; i < names.length; i += 25) {
      const ups = await Promise.all(
        names.slice(i, i + 25).map((n) => admin.storage.from('id-docs').upload(n, new Blob(['x'], { type: 'image/jpeg' }), { contentType: 'image/jpeg' })),
      );
      for (const u of ups) assert.equal(u.error, null);
    }
    const exported = await callAccount(crew, 'export');
    assert.equal(exported.json.stored_documents['id-docs'].length, names.length);
    const res = await callAccount(crew, 'delete');
    assert.equal(res.status, 200);
    const { data: left } = await admin.storage.from('id-docs').list(crew.id, { limit: 1000 });
    assert.equal(left.length, 0);
    const { data: leftSub } = await admin.storage.from('id-docs').list(`${crew.id}/old`);
    assert.equal(leftSub.length, 0);
  });
});

// ---------------------------------------------------------------------------
// Feature gaps (2026-12): job details, employer names, ID review, notifications
// ---------------------------------------------------------------------------

/** A crew member who applied to `owner`'s open job. */
async function applicantOf(owner, tag) {
  const crew = await signUp(tag, { role: 'CREW', name: `Crew ${tag}` });
  const { data, error } = await crew.client
    .from('applications')
    .insert({ job_id: owner.jobId, crew_user_id: crew.id })
    .select('id')
    .single();
  if (error) throw error;
  return { ...crew, appId: data.id };
}

/** A platform admin. ADMIN can only be granted with the service role. */
async function makeAdmin(tag) {
  const user = await signUp(tag, { role: 'CREW', name: 'Admin' });
  const { error } = await admin.from('users').update({ role: 'ADMIN' }).eq('id', user.id);
  if (error) throw error;
  return user;
}

/** A user who has uploaded an ID document (pending review). */
async function withIdUpload(tag, role = 'CREW') {
  const user = await signUp(tag, { role, name: 'Uploader' });
  const path = `${user.id}/id-document`;
  const up = await user.client.storage.from('id-docs').upload(path, new Blob(['x'], { type: 'image/jpeg' }), { contentType: 'image/jpeg' });
  if (up.error) throw up.error;
  const v = await user.client.from('verifications').upsert({ user_id: user.id, doc_path: path }, { onConflict: 'user_id' });
  if (v.error) throw v.error;
  return { ...user, path };
}

const notificationsFor = async (userId) =>
  (await admin.from('notifications').select('kind, params, link').eq('user_id', userId)).data ?? [];

describe('Job visibility for applicants', () => {
  test('an applicant still sees a job after it closes; others do not', async () => {
    const owner = await ownerWithOpenJob('visowner');
    const crew = await applicantOf(owner, 'visapp');
    const outsider = await signUp('visout', { role: 'CREW', name: 'Outsider' });
    await owner.client.from('jobs').update({ status: 'CLOSED' }).eq('id', owner.jobId);

    const mine = await crew.client.from('jobs').select('title').eq('id', owner.jobId).maybeSingle();
    assert.equal(mine.data?.title, 'Deckhand');
    const theirs = await outsider.client.from('jobs').select('title').eq('id', owner.jobId).maybeSingle();
    assert.equal(theirs.data, null);
  });

  test('employer names are shown for open jobs only, not for others’ drafts', async () => {
    const owner = await ownerWithOpenJob('namesowner');
    const { data: draft } = await owner.client
      .from('jobs')
      .insert({ owner_org_id: owner.orgId, title: 'Secret', role: 'Chef', start_date: '2030-01-01', status: 'DRAFT' })
      .select('id')
      .single();
    const crew = await signUp('namescrew', { role: 'CREW', name: 'Alex' });
    const { data } = await crew.client.rpc('job_employer_names', { p_jobs: [owner.jobId, draft.id] });
    assert.deepEqual(
      data.map((r) => r.job_id),
      [owner.jobId],
    );
    assert.equal(data[0].employer, 'Org namesowner');
  });
});

describe('Identity verification review', () => {
  test('crew and employers cannot see the review queue or approve anyone', async () => {
    const target = await withIdUpload('revtarget');
    for (const who of [target, await ownerWithOpenJob('revowner')]) {
      assert.ok((await who.client.rpc('admin_verification_queue')).error);
      assert.ok((await who.client.rpc('review_verification', { p_user: target.id, p_approve: true })).error);
    }
    const { data } = await admin.from('verifications').select('kyc_status').eq('user_id', target.id).single();
    assert.equal(data.kyc_status, 'pending');
  });

  test('an admin can read the document and approve it; the user is notified', async () => {
    const target = await withIdUpload('revok');
    const reviewer = await makeAdmin('revadmin');
    const { data: queue } = await reviewer.client.rpc('admin_verification_queue');
    assert.ok(queue.some((q) => q.user_id === target.id && q.kyc_status === 'pending'));
    const signed = await reviewer.client.storage.from('id-docs').createSignedUrl(target.path, 60);
    assert.equal(signed.error, null);

    const { error } = await reviewer.client.rpc('review_verification', { p_user: target.id, p_approve: true });
    assert.equal(error, null);
    const { data } = await admin.from('verifications').select('kyc_status, reviewed_by').eq('user_id', target.id).single();
    assert.equal(data.kyc_status, 'verified');
    assert.equal(data.reviewed_by, reviewer.id);
    assert.ok((await notificationsFor(target.id)).some((n) => n.kind === 'id_verified'));
  });

  test('re-uploading after approval sends the document back to review', async () => {
    const target = await withIdUpload('revagain');
    const reviewer = await makeAdmin('revadmin2');
    await reviewer.client.rpc('review_verification', { p_user: target.id, p_approve: true });
    await target.client.from('verifications').update({ doc_path: target.path }).eq('user_id', target.id);
    const { data } = await admin.from('verifications').select('kyc_status').eq('user_id', target.id).single();
    assert.equal(data.kyc_status, 'pending');
  });

  test('an admin cannot approve their own document', async () => {
    const self = await withIdUpload('revself');
    await admin.from('users').update({ role: 'ADMIN' }).eq('id', self.id);
    assert.ok((await self.client.rpc('review_verification', { p_user: self.id, p_approve: true })).error);
  });

  test('an employer cannot open another user’s ID document', async () => {
    const target = await withIdUpload('docpriv');
    const owner = await ownerWithOpenJob('docowner');
    const signed = await owner.client.storage.from('id-docs').createSignedUrl(target.path, 60);
    assert.ok(signed.error || !signed.data?.signedUrl);
  });

  test('the "ID verified" badge is visible only with a hiring relationship', async () => {
    const owner = await ownerWithOpenJob('badgeowner');
    const crew = await applicantOf(owner, 'badgecrew');
    await admin.from('verifications').insert({ user_id: crew.id, doc_path: `${crew.id}/id-document`, kyc_status: 'verified' });
    const stranger = await ownerWithOpenJob('badgestranger');

    assert.equal((await owner.client.rpc('is_identity_verified', { p_user: crew.id })).data, true);
    assert.equal((await crew.client.rpc('is_identity_verified', { p_user: crew.id })).data, true);
    assert.equal((await stranger.client.rpc('is_identity_verified', { p_user: crew.id })).data, null);
  });
});

describe('Notifications', () => {
  test('hiring events notify the right people, and only them', async () => {
    const owner = await ownerWithOpenJob('notowner');
    const crew = await applicantOf(owner, 'notcrew');
    assert.ok((await notificationsFor(owner.id)).some((n) => n.kind === 'new_applicant' && n.link === `/job/${owner.jobId}`));

    await owner.client.rpc('transition_application', { p_application: crew.appId, p_status: 'SHORTLISTED' });
    const crewNotes = await notificationsFor(crew.id);
    assert.ok(crewNotes.some((n) => n.kind === 'application_status' && n.params.status === 'SHORTLISTED'));

    await send(owner, crew.id, 'Welcome aboard');
    const msg = (await notificationsFor(crew.id)).find((n) => n.kind === 'message');
    assert.equal(msg.link, `/chat/${owner.id}`);
    assert.equal(msg.params.body, undefined, 'message text is not copied into notifications');
  });

  test('users cannot create, read others’, or rewrite notifications', async () => {
    const owner = await ownerWithOpenJob('notowner2');
    const crew = await applicantOf(owner, 'notcrew2');
    const mallory = await signUp('notmal', { role: 'CREW', name: 'Mallory' });

    const forged = await mallory.client
      .from('notifications')
      .insert({ user_id: crew.id, kind: 'id_verified', params: {} });
    assert.ok(forged.error);
    assert.ok((await mallory.client.rpc('notify_user', { p_user: crew.id, p_kind: 'x', p_params: {}, p_link: '/' })).error);

    const peek = await mallory.client.from('notifications').select('id').eq('user_id', owner.id);
    assert.deepEqual(peek.data, []);

    const { data: own } = await owner.client.from('notifications').select('id').limit(1).single();
    await owner.client.from('notifications').update({ kind: 'id_verified', link: 'https://evil.example' }).eq('id', own.id);
    await owner.client.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', own.id);
    const { data } = await admin.from('notifications').select('kind, link, read_at').eq('id', own.id).single();
    assert.equal(data.kind, 'new_applicant');
    assert.ok(data.link.startsWith('/job/'));
    assert.ok(data.read_at);
  });

  test('push tokens: only well-formed tokens, only your own', async () => {
    const a = await signUp('pusha', { role: 'CREW', name: 'A' });
    const b = await signUp('pushb', { role: 'CREW', name: 'B' });
    assert.ok((await a.client.rpc('register_push_token', { p_token: 'not-a-token' })).error);
    assert.equal((await a.client.rpc('register_push_token', { p_token: `ExponentPushToken[a${stamp}]`, p_platform: 'android' })).error, null);
    assert.ok((await b.client.from('push_tokens').insert({ token: `ExponentPushToken[b${stamp}]`, user_id: a.id })).error);
    assert.deepEqual((await b.client.from('push_tokens').select('token').eq('user_id', a.id)).data, []);
  });

  test('notification settings belong to their owner', async () => {
    const a = await signUp('prefa', { role: 'CREW', name: 'A' });
    const b = await signUp('prefb', { role: 'CREW', name: 'B' });
    assert.equal((await a.client.from('notification_settings').upsert({ user_id: a.id, email_enabled: false })).error, null);
    assert.ok((await b.client.from('notification_settings').upsert({ user_id: a.id, email_enabled: true })).error);
    const { data } = await admin.from('notification_settings').select('email_enabled').eq('user_id', a.id).single();
    assert.equal(data.email_enabled, false);
  });

  test('the notify function refuses callers without the shared secret', async () => {
    for (const headers of [{}, { 'x-notify-secret': 'guess' }]) {
      const res = await fetch(`${URL}/functions/v1/notify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ id: '00000000-0000-0000-0000-000000000000' }),
      });
      assert.equal(res.status, 401);
    }
  });
});

// ---------------------------------------------------------------------------
// Vessel management, crew requirements and CVs (20261207000000)
// ---------------------------------------------------------------------------

/** An employer with a company and one vessel (max crew 10). */
async function ownerWithVessel(tag) {
  const owner = await ownerWithOpenJob(tag);
  const { data: vessel, error } = await owner.client
    .from('vessels')
    .insert({ owner_org_id: owner.orgId, name: `Vessel ${tag}`, type: 'Motor Yacht', length_m: 40, max_crew: 10 })
    .select('id')
    .single();
  if (error) throw error;
  return { ...owner, vesselId: vessel.id };
}

describe('Vessels and crew requirements', () => {
  test('only the vessel’s own company can see and change its crew requirements', async () => {
    const owner = await ownerWithVessel('slotowner');
    const rival = await ownerWithVessel('slotrival');
    const crew = await signUp('slotcrew', { role: 'CREW', name: 'Alex' });

    const mine = await owner.client
      .from('vessel_crew_slots')
      .insert({ vessel_id: owner.vesselId, position: 'deckhand', required: 2, onboard: 1 })
      .select('id')
      .single();
    assert.equal(mine.error, null);

    assert.deepEqual((await rival.client.from('vessel_crew_slots').select('id').eq('id', mine.data.id)).data, []);
    assert.deepEqual((await crew.client.from('vessel_crew_slots').select('id').eq('id', mine.data.id)).data, []);
    assert.ok(
      (await rival.client.from('vessel_crew_slots').insert({ vessel_id: owner.vesselId, position: 'chef', required: 1 })).error,
    );
    await rival.client.from('vessel_crew_slots').update({ required: 0 }).eq('id', mine.data.id);
    await rival.client.from('vessel_crew_slots').delete().eq('id', mine.data.id);
    const { data } = await admin.from('vessel_crew_slots').select('required').eq('id', mine.data.id).single();
    assert.equal(data.required, 2);
  });

  test('crew requirements cannot exceed the vessel’s maximum crew', async () => {
    const owner = await ownerWithVessel('capowner');
    assert.equal(
      (await owner.client.from('vessel_crew_slots').insert({ vessel_id: owner.vesselId, position: 'deckhand', required: 8 })).error,
      null,
    );
    assert.ok(
      (await owner.client.from('vessel_crew_slots').insert({ vessel_id: owner.vesselId, position: 'chef', required: 3 })).error,
    );
    assert.ok((await owner.client.from('vessels').update({ max_crew: 5 }).eq('id', owner.vesselId)).error);
    const { data } = await admin.from('vessels').select('max_crew').eq('id', owner.vesselId).single();
    assert.equal(data.max_crew, 10);
  });

  test('an Other position needs a custom title, and a position is listed once per vessel', async () => {
    const owner = await ownerWithVessel('otherowner');
    const c = owner.client.from('vessel_crew_slots');
    assert.ok((await c.insert({ vessel_id: owner.vesselId, position: 'other', required: 1 })).error);
    assert.ok((await c.insert({ vessel_id: owner.vesselId, position: 'astronaut', required: 1 })).error);
    assert.equal((await c.insert({ vessel_id: owner.vesselId, position: 'other', custom_title: 'Bosun', required: 1 })).error, null);
    assert.ok((await c.insert({ vessel_id: owner.vesselId, position: 'other', custom_title: 'bosun', required: 1 })).error);
  });

  test('a vacancy cannot use another company’s vessel or another vessel’s position', async () => {
    const owner = await ownerWithVessel('vacowner');
    const rival = await ownerWithVessel('vacrival');
    const { data: rivalSlot } = await rival.client
      .from('vessel_crew_slots')
      .insert({ vessel_id: rival.vesselId, position: 'chef', required: 1 })
      .select('id')
      .single();
    const base = { owner_org_id: owner.orgId, title: 'Chef', role: 'Chef', start_date: '2030-01-01', status: 'DRAFT' };

    assert.ok((await owner.client.from('jobs').insert({ ...base, vessel_id: rival.vesselId })).error);
    assert.ok(
      (await owner.client.from('jobs').insert({ ...base, vessel_id: owner.vesselId, crew_slot_id: rivalSlot.id })).error,
    );
    const { data: ownSlot } = await owner.client
      .from('vessel_crew_slots')
      .insert({ vessel_id: owner.vesselId, position: 'chef', required: 1 })
      .select('id')
      .single();
    const ok = await owner.client
      .from('jobs')
      .insert({ ...base, vessel_id: owner.vesselId, crew_slot_id: ownSlot.id })
      .select('id')
      .single();
    assert.equal(ok.error, null);
    // Moving an existing vacancy onto a rival's vessel is refused too.
    assert.ok((await owner.client.from('jobs').update({ vessel_id: rival.vesselId, crew_slot_id: null }).eq('id', ok.data.id)).error);
  });
});

describe('Type of work, Skipper and required certificates', () => {
  test('only the vessel’s company sets its type of work, from the fixed list', async () => {
    const owner = await ownerWithVessel('opowner');
    const rival = await ownerWithVessel('oprival');
    const v = () => owner.client.from('vessels');
    assert.equal((await v().update({ operation: 'day_charter' }).eq('id', owner.vesselId)).error, null);
    assert.ok((await v().update({ operation: 'party_boat' }).eq('id', owner.vesselId)).error);
    await rival.client.from('vessels').update({ operation: 'private' }).eq('id', owner.vesselId);
    const { data } = await admin.from('vessels').select('operation').eq('id', owner.vesselId).single();
    assert.equal(data.operation, 'day_charter');
  });

  test('Skipper is a listed position in crew plans', async () => {
    const owner = await ownerWithVessel('skipowner');
    const c = owner.client.from('vessel_crew_slots');
    assert.equal((await c.insert({ vessel_id: owner.vesselId, position: 'skipper', required: 1 })).error, null);
    assert.ok((await c.insert({ vessel_id: owner.vesselId, position: 'skipper', required: 1 })).error);
  });

  test('a job’s required certificate list is bounded', async () => {
    const owner = await ownerWithVessel('certowner');
    const base = { owner_org_id: owner.orgId, title: 'Deckhand', role: 'Deckhand', start_date: '2030-01-01', status: 'DRAFT' };
    assert.equal(
      (await owner.client.from('jobs').insert({ ...base, requires_cert_types: ['STCW', 'ENG1', 'POWERBOAT_L2'] })).error,
      null,
    );
    const tooMany = Array.from({ length: 26 }, (_, i) => `CERT_${i}`);
    assert.ok((await owner.client.from('jobs').insert({ ...base, requires_cert_types: tooMany })).error);
    assert.ok((await owner.client.from('jobs').insert({ ...base, requires_cert_types: ['X'.repeat(1600)] })).error);
  });
});

describe('Crew CVs', () => {
  const pdf = () => new Blob(['%PDF-1.4\n% test cv\n'], { type: 'application/pdf' });

  test('only the crew member and employers they applied to can open a CV', async () => {
    const owner = await ownerWithOpenJob('cvowner');
    const crew = await applicantOf(owner, 'cvcrew');
    const otherOwner = await ownerWithOpenJob('cvother');
    const otherCrew = await signUp('cvpeer', { role: 'CREW', name: 'Peer' });
    const path = `${crew.id}/cv.pdf`;

    const up = await crew.client.storage.from('crew-cvs').upload(path, pdf(), { contentType: 'application/pdf', upsert: true });
    assert.equal(up.error, null);
    assert.equal((await crew.client.from('crew_profiles').update({ cv_url: path }).eq('user_id', crew.id)).error, null);

    assert.equal((await crew.client.storage.from('crew-cvs').createSignedUrl(path, 60)).error, null);
    assert.equal((await owner.client.storage.from('crew-cvs').createSignedUrl(path, 60)).error, null);
    assert.ok((await otherOwner.client.storage.from('crew-cvs').createSignedUrl(path, 60)).error);
    assert.ok((await otherCrew.client.storage.from('crew-cvs').createSignedUrl(path, 60)).error);
  });

  test('crew cannot write into someone else’s CV folder or point their profile at it', async () => {
    const victim = await signUp('cvvictim', { role: 'CREW', name: 'Victim' });
    const attacker = await signUp('cvattacker', { role: 'CREW', name: 'Attacker' });
    const up = await attacker.client.storage
      .from('crew-cvs')
      .upload(`${victim.id}/cv.pdf`, pdf(), { contentType: 'application/pdf', upsert: true });
    assert.ok(up.error);
    assert.ok(
      (await attacker.client.from('crew_profiles').update({ cv_url: `${victim.id}/cv.pdf` }).eq('user_id', attacker.id)).error,
    );
  });

  test('only PDFs are accepted as CVs', async () => {
    const crew = await signUp('cvtype', { role: 'CREW', name: 'Alex' });
    const up = await crew.client.storage
      .from('crew-cvs')
      .upload(`${crew.id}/cv.pdf`, new Blob(['<html>'], { type: 'text/html' }), { contentType: 'text/html' });
    assert.ok(up.error);
  });
});

// ---------------------------------------------------------------------------
// Privacy gaps (20261214000000): who can read crew, and what an employer's
// deleted account leaves behind.
// ---------------------------------------------------------------------------

describe('Crew data is limited to employers the crew member applied to', () => {
  let crew;
  let hiring;
  let stranger;

  const visibleTo = async (who) => {
    const [profiles, certs, dates] = await Promise.all([
      who.client.from('crew_profiles').select('*').eq('user_id', crew.id),
      who.client.from('certifications').select('*').eq('crew_user_id', crew.id),
      who.client.from('availability').select('*').eq('crew_user_id', crew.id),
    ]);
    return [profiles, certs, dates].map((r) => {
      assert.equal(r.error, null);
      return r.data.length;
    });
  };

  before(async () => {
    hiring = await ownerWithOpenJob('crewhiring');
    stranger = await ownerWithOpenJob('crewstranger');
    crew = await applicantOf(hiring, 'crewpriv');
    const own = crew.client;
    const results = await Promise.all([
      own.from('crew_profiles').update({ name: 'Priva Seas', primary_role: 'Chef', min_day_rate: 321 }).eq('user_id', crew.id),
      own.from('certifications').insert({ crew_user_id: crew.id, type: 'ENG1' }),
      own.from('availability').insert({ crew_user_id: crew.id, start_date: '2027-05-01', end_date: '2027-09-01' }),
    ]);
    results.forEach((r) => assert.equal(r.error, null));
  });

  test('an employer with no application from them reads nothing', async () => {
    assert.deepEqual(await visibleTo(stranger), [0, 0, 0]);
  });

  test('an employer cannot list the crew database', async () => {
    const { data } = await stranger.client.from('crew_profiles').select('user_id');
    assert.deepEqual(data, []);
    const { data: certs } = await stranger.client.from('certifications').select('id');
    assert.deepEqual(certs, []);
  });

  test('the employer they applied to, and the crew member, still can', async () => {
    assert.deepEqual(await visibleTo(hiring), [1, 1, 1]);
    assert.deepEqual(await visibleTo(crew), [1, 1, 1]);
  });

  test('other crew members read nothing', async () => {
    const peer = await signUp('crewpeer', { role: 'CREW', name: 'Peer' });
    assert.deepEqual(await visibleTo(peer), [0, 0, 0]);
  });

  test('sharing a location shows employers a name and position, never the profile', async () => {
    const cards = async (who) => {
      const { data, error } = await who.client.rpc('shared_crew_cards', { p_crew: [crew.id] });
      assert.equal(error, null);
      return data;
    };
    const share = (on) =>
      crew.client
        .from('crew_locations')
        .upsert({ crew_user_id: crew.id, label: 'Antibes', lat: 43.6, lng: 7.1, share_with_owners: on });

    assert.equal((await share(false)).error, null);
    assert.deepEqual(await cards(stranger), []);

    assert.equal((await share(true)).error, null);
    assert.deepEqual(await cards(stranger), [{ user_id: crew.id, name: 'Priva Seas', primary_role: 'Chef' }]);
    assert.deepEqual(await visibleTo(stranger), [0, 0, 0]);

    const peer = await signUp('cardpeer', { role: 'CREW', name: 'Peer' });
    assert.deepEqual(await cards(peer), []);
    const anon = createClient(URL, ANON, opts);
    assert.ok((await anon.rpc('shared_crew_cards', { p_crew: [crew.id] })).error);
  });
});

describe('Deleting an employer account removes what only they managed', () => {
  const count = async (table, column, value) => {
    const { count: total, error } = await admin.from(table).select('*', { count: 'exact', head: true }).eq(column, value);
    assert.equal(error, null);
    return total;
  };
  const leftovers = async (orgId) => [
    await count('owner_orgs', 'id', orgId),
    await count('vessels', 'owner_org_id', orgId),
    await count('jobs', 'owner_org_id', orgId),
  ];

  test('the last member leaving takes the company, vessels and jobs along', async () => {
    const owner = await ownerWithVessel('delowner');
    const bystander = await ownerWithVessel('delbystander');
    await applicantOf(owner, 'delcrew');
    assert.deepEqual(await leftovers(owner.orgId), [1, 1, 1]);

    const { data } = await owner.client.auth.getSession();
    const res = await fetch(`${URL}/functions/v1/account`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: ANON, Authorization: `Bearer ${data.session.access_token}` },
      body: JSON.stringify({ action: 'delete' }),
    });
    assert.equal(res.status, 200);

    assert.deepEqual(await leftovers(owner.orgId), [0, 0, 0]);
    assert.equal(await count('applications', 'job_id', owner.jobId), 0);
    assert.deepEqual(await leftovers(bystander.orgId), [1, 1, 1]);
  });

  test('a company with another member stays until the last one leaves', async () => {
    const first = await ownerWithVessel('delfirst');
    const second = await signUp('delsecond', { role: 'OWNER', name: 'Mate' });
    const { error } = await admin.from('owner_org_members').insert({ org_id: first.orgId, user_id: second.id });
    assert.equal(error, null);

    assert.equal((await admin.auth.admin.deleteUser(first.id)).error, null);
    assert.deepEqual(await leftovers(first.orgId), [1, 1, 1]);
    assert.equal((await admin.auth.admin.deleteUser(second.id)).error, null);
    assert.deepEqual(await leftovers(first.orgId), [0, 0, 0]);
  });
});

// ---------------------------------------------------------------------------
// Privacy fixes (20261215000000): ID documents, vessel details, vessel positions
// ---------------------------------------------------------------------------

describe('ID documents', () => {
  test('a verification request can only point at the user’s own document', async () => {
    const target = await withIdUpload('idtarget');
    const mallory = await signUp('idmallory', { role: 'CREW', name: 'Mallory' });
    for (const doc_path of [target.path, `${mallory.id}/../${target.id}/id-document`]) {
      const { error } = await mallory.client
        .from('verifications')
        .upsert({ user_id: mallory.id, doc_path }, { onConflict: 'user_id' });
      assert.ok(error, `pointing at ${doc_path} must be refused`);
    }
    const { data } = await admin.from('verifications').select('doc_path').eq('user_id', mallory.id).maybeSingle();
    assert.equal(data?.doc_path ?? null, null);
  });

  test('an approved document cannot be replaced or removed without a new review', async () => {
    const target = await withIdUpload('idswap');
    const reviewer = await makeAdmin('idswapadmin');
    assert.equal((await reviewer.client.rpc('review_verification', { p_user: target.id, p_approve: true })).error, null);

    const bucket = target.client.storage.from('id-docs');
    await bucket.upload(target.path, new Blob(['forged'], { type: 'image/jpeg' }), { contentType: 'image/jpeg', upsert: true });
    await bucket.update(target.path, new Blob(['forged'], { type: 'image/jpeg' }), { contentType: 'image/jpeg' });
    await bucket.remove([target.path]);
    await bucket.upload(target.path, new Blob(['forged'], { type: 'image/jpeg' }), { contentType: 'image/jpeg' });

    const { data: file, error } = await admin.storage.from('id-docs').download(target.path);
    assert.equal(error, null);
    assert.equal(await file.text(), 'x');
  });

  test('a new document goes under a new name and back to review; older files can be deleted', async () => {
    const target = await withIdUpload('idnew');
    const reviewer = await makeAdmin('idnewadmin');
    await reviewer.client.rpc('review_verification', { p_user: target.id, p_approve: true });
    const path = `${target.id}/id-${Date.now()}`;
    const up = await target.client.storage.from('id-docs').upload(path, new Blob(['y'], { type: 'image/jpeg' }), { contentType: 'image/jpeg' });
    assert.equal(up.error, null);
    const v = await target.client.from('verifications').update({ doc_path: path }).eq('user_id', target.id);
    assert.equal(v.error, null);
    const { data } = await admin.from('verifications').select('kyc_status, doc_path').eq('user_id', target.id).single();
    assert.deepEqual(data, { kyc_status: 'pending', doc_path: path });

    // The older file can now be deleted; the one on record cannot.
    await target.client.storage.from('id-docs').remove([target.path, path]);
    const { data: left } = await admin.storage.from('id-docs').list(target.id);
    assert.deepEqual(
      left.map((f) => f.name),
      [path.split('/')[1]],
    );
  });
});

describe('Vessel details and positions', () => {
  const nameSeenBy = async (who, vesselId) =>
    (await who.client.from('vessels').select('name').eq('id', vesselId).maybeSingle()).data?.name ?? null;

  test('a vessel is visible only to its company and through a job the reader can see', async () => {
    const owner = await ownerWithVessel('vowner');
    const rival = await ownerWithVessel('vrival');
    const crew = await signUp('vcrew', { role: 'CREW', name: 'Alex' });
    assert.equal(await nameSeenBy(owner, owner.vesselId), 'Vessel vowner');
    assert.equal(await nameSeenBy(crew, owner.vesselId), null);
    assert.equal(await nameSeenBy(rival, owner.vesselId), null);

    await owner.client.from('jobs').update({ vessel_id: owner.vesselId }).eq('id', owner.jobId);
    assert.equal(await nameSeenBy(crew, owner.vesselId), 'Vessel vowner');

    const applicant = await applicantOf(owner, 'vapplicant');
    await owner.client.from('jobs').update({ status: 'CLOSED' }).eq('id', owner.jobId);
    assert.equal(await nameSeenBy(applicant, owner.vesselId), 'Vessel vowner');
    assert.equal(await nameSeenBy(crew, owner.vesselId), null);
  });

  test('radio identity (MMSI) and private notes are never readable through the API', async () => {
    const owner = await ownerWithVessel('vmmsi');
    await owner.client.from('jobs').update({ vessel_id: owner.vesselId }).eq('id', owner.jobId);
    const { error: upd } = await admin.from('vessels').update({ mmsi: '235000001', notes: 'safe code 1234' }).eq('id', owner.vesselId);
    assert.equal(upd, null);
    const crew = await signUp('vmmsicrew', { role: 'CREW', name: 'Alex' });
    for (const who of [crew, owner]) {
      for (const cols of ['mmsi', 'notes', '*']) {
        const { data } = await who.client.from('vessels').select(cols).eq('id', owner.vesselId).maybeSingle();
        assert.equal(data?.mmsi ?? data?.notes ?? null, null, `${cols} leaked`);
      }
    }
  });

  test('a vessel’s map position is shown to crew only while it has an open vacancy', async () => {
    const owner = await ownerWithVessel('vpos');
    const advertised = await ownerWithVessel('vposother');
    await advertised.client.from('jobs').update({ vessel_id: advertised.vesselId }).eq('id', advertised.jobId);
    const pos = await owner.client
      .from('vessel_positions')
      .upsert({ vessel_id: owner.vesselId, label: 'Palma', lat: 39.6, lng: 2.6 });
    assert.equal(pos.error, null);

    const crew = await signUp('vposcrew', { role: 'CREW', name: 'Alex' });
    const seen = async () =>
      (await crew.client.from('vessel_positions').select('label').eq('vessel_id', owner.vesselId)).data?.length ?? 0;
    assert.equal(await seen(), 0);

    await owner.client.from('jobs').update({ vessel_id: owner.vesselId }).eq('id', owner.jobId);
    assert.equal(await seen(), 1);
    await owner.client.from('jobs').update({ status: 'CLOSED' }).eq('id', owner.jobId);
    assert.equal(await seen(), 0);
  });
});

// ---------------------------------------------------------------------------
// Blocker fixes (20261215000100): vessel delete, one company per employer
// ---------------------------------------------------------------------------

describe('Vessel deletion and companies', () => {
  test('a vessel with a vacancy from its crew plan can be deleted; the job stays', async () => {
    const owner = await ownerWithVessel('vdel');
    const { data: slot, error: slotErr } = await owner.client
      .from('vessel_crew_slots')
      .insert({ vessel_id: owner.vesselId, position: 'deckhand', required: 1 })
      .select('id')
      .single();
    assert.equal(slotErr, null);
    const link = await owner.client
      .from('jobs')
      .update({ vessel_id: owner.vesselId, crew_slot_id: slot.id })
      .eq('id', owner.jobId);
    assert.equal(link.error, null);

    const { error } = await owner.client.from('vessels').delete().eq('id', owner.vesselId);
    assert.equal(error, null);
    const { data: job } = await admin.from('jobs').select('vessel_id, crew_slot_id, status').eq('id', owner.jobId).single();
    assert.deepEqual(job, { vessel_id: null, crew_slot_id: null, status: 'OPEN' });
  });

  test('a job still cannot point at another vessel’s position', async () => {
    const owner = await ownerWithVessel('vslotx');
    const { data: slot } = await owner.client
      .from('vessel_crew_slots')
      .insert({ vessel_id: owner.vesselId, position: 'chef', required: 1 })
      .select('id')
      .single();
    const { error } = await owner.client.from('jobs').update({ crew_slot_id: slot.id }).eq('id', owner.jobId);
    assert.ok(error);
  });

  test('creating a company again returns the one the employer already has', async () => {
    const owner = await ownerWithOpenJob('orgonce');
    const again = await owner.client.rpc('create_owner_org', { p_name: 'Second Co' });
    assert.equal(again.error, null);
    assert.equal(again.data.id, owner.orgId);
    const [a, b] = await Promise.all([
      owner.client.rpc('create_owner_org', { p_name: 'Race A' }),
      owner.client.rpc('create_owner_org', { p_name: 'Race B' }),
    ]);
    assert.deepEqual([a.data.id, b.data.id], [owner.orgId, owner.orgId]);
    const { data: orgs } = await admin.from('owner_org_members').select('org_id').eq('user_id', owner.id);
    assert.equal(orgs.length, 1);
    const { data: org } = await admin.from('owner_orgs').select('name').eq('id', owner.orgId).single();
    assert.equal(org.name, 'Org orgonce');
  });
});

// ---------------------------------------------------------------------------
// Block, report and the support inbox (20261215000200)
// ---------------------------------------------------------------------------

describe('Block, report and support inbox', () => {
  const pairKey = (a, b) => [a, b].sort().join('_');
  const send = (from, to, body = 'hello') =>
    from.client.from('messages').insert({ thread_id: pairKey(from.id, to.id), sender_id: from.id, receiver_id: to.id, body });

  /** An employer and a crew member who applied to their job, so they can chat. */
  async function chatPair(tag) {
    const owner = await ownerWithOpenJob(`${tag}o`);
    const crew = await applicantOf(owner, `${tag}c`);
    return { owner, crew };
  }

  test('a block stops messages both ways until it is lifted', async () => {
    const { owner, crew } = await chatPair('blk');
    assert.equal((await send(crew, owner)).error, null);

    assert.equal((await crew.client.from('user_blocks').insert({ blocker_id: crew.id, blocked_id: owner.id })).error, null);
    assert.ok((await send(owner, crew)).error, 'blocked person can still write');
    assert.ok((await send(crew, owner)).error, 'blocker can still write');

    // The blocked person cannot see or lift the block.
    assert.deepEqual((await owner.client.from('user_blocks').select('blocker_id')).data, []);
    await owner.client.from('user_blocks').delete().eq('blocker_id', crew.id);
    assert.ok((await send(owner, crew)).error);

    assert.equal((await crew.client.from('user_blocks').delete().eq('blocked_id', owner.id)).error, null);
    assert.equal((await send(owner, crew)).error, null);
  });

  test('blocks and reports can only be made by yourself, about someone you talk to', async () => {
    const { owner, crew } = await chatPair('rep');
    const stranger = await signUp('repstranger', { role: 'CREW', name: 'Stranger' });
    assert.ok((await stranger.client.from('user_blocks').insert({ blocker_id: crew.id, blocked_id: owner.id })).error);
    assert.ok((await stranger.client.from('user_blocks').insert({ blocker_id: stranger.id, blocked_id: owner.id })).error);
    const report = (who, about, extra = {}) =>
      who.client.from('user_reports').insert({ reporter_id: who.id, reported_id: about.id, reason: 'spam', ...extra });
    assert.ok((await report(stranger, owner)).error, 'stranger reported');
    assert.ok((await report(crew, owner, { status: 'closed' })).error, 'reporter set the status');
    assert.ok((await stranger.client.from('user_reports').insert({ reporter_id: crew.id, reported_id: owner.id, reason: 'spam' })).error);
    assert.equal((await report(crew, owner, { details: 'Asked for a fee' })).error, null);

    // Only the reporter sees their report; nobody can change it.
    assert.equal((await crew.client.from('user_reports').select('id')).data.length, 1);
    assert.deepEqual((await owner.client.from('user_reports').select('id')).data, []);
    await crew.client.from('user_reports').update({ status: 'closed' }).eq('reporter_id', crew.id);
    const { data } = await admin.from('user_reports').select('status').eq('reporter_id', crew.id).single();
    assert.equal(data.status, 'open');
  });

  test('a data export lists the user’s own blocks and reports, never reports about them', async () => {
    const { owner, crew } = await chatPair('exp');
    await crew.client.from('user_blocks').insert({ blocker_id: crew.id, blocked_id: owner.id });
    await crew.client.from('user_reports').insert({ reporter_id: crew.id, reported_id: owner.id, reason: 'spam' });
    const exportOf = async (who) => {
      const token = (await who.client.auth.getSession()).data.session.access_token;
      const res = await fetch(`${URL}/functions/v1/account`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, apikey: ANON, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'export' }),
      });
      assert.equal(res.status, 200);
      return res.json();
    };
    const mine = await exportOf(crew);
    assert.deepEqual(mine.blocked_users.map((b) => b.blocked_id), [owner.id]);
    assert.deepEqual(mine.reports_made.map((r) => r.reason), ['spam']);
    const theirs = await exportOf(owner);
    assert.deepEqual([theirs.blocked_users, theirs.reports_made], [[], []]);
  });

  test('only admins see the reports and support inbox, and they are notified', async () => {
    const reviewer = await makeAdmin('inboxadmin');
    const { owner, crew } = await chatPair('inbox');
    await crew.client.from('user_reports').insert({ reporter_id: crew.id, reported_id: owner.id, reason: 'harassment' });
    const sup = await crew.client.from('support_messages').insert({ user_id: crew.id, body: 'Help please' });
    assert.equal(sup.error, null);
    assert.ok((await crew.client.from('support_messages').insert({ user_id: crew.id, body: 'x', status: 'closed' })).error);

    for (const who of [crew, owner]) {
      assert.ok((await who.client.rpc('admin_reports_queue')).error);
      assert.ok((await who.client.rpc('admin_support_queue')).error);
      assert.ok((await who.client.rpc('admin_set_inbox_status', { p_kind: 'support', p_id: crypto.randomUUID(), p_closed: true })).error);
    }

    const { data: reports } = await reviewer.client.rpc('admin_reports_queue');
    const mine = reports.find((r) => r.reported_id === owner.id);
    assert.equal(mine.reason, 'harassment');
    const { data: support } = await reviewer.client.rpc('admin_support_queue');
    const msg = support.find((s) => s.body === 'Help please');
    assert.ok(msg);
    assert.equal((await reviewer.client.rpc('admin_set_inbox_status', { p_kind: 'support', p_id: msg.id, p_closed: true })).error, null);
    assert.equal((await admin.from('support_messages').select('status').eq('id', msg.id).single()).data.status, 'closed');

    const kinds = (await notificationsFor(reviewer.id)).map((n) => n.kind);
    assert.ok(kinds.includes('admin_report') && kinds.includes('admin_support'));
    assert.ok((await notificationsFor(reviewer.id)).every((n) => JSON.stringify(n.params) === '{}'));
  });
  test('one account can send at most 20 messages a minute, and can’t back-date them', async () => {
    const { owner, crew } = await chatPair('rlm');
    for (let i = 0; i < 20; i++) {
      const ok = await send(crew, owner, `m${i}`);
      assert.equal(ok.error, null, `message ${i}`);
    }
    const over = await send(crew, owner, 'one too many');
    assert.equal(over.error?.code, 'PT429');
    // Back-dating doesn't help: the server sets the time.
    const backdated = await crew.client.from('messages').insert({
      thread_id: pairKey(crew.id, owner.id), sender_id: crew.id, receiver_id: owner.id, body: 'old', sent_at: '2000-01-01T00:00:00Z',
    });
    assert.equal(backdated.error?.code, 'PT429');
    // The other person is not affected.
    assert.equal((await send(owner, crew, 'reply')).error, null);
  });

  test('one account can send at most 5 reports and 5 support messages an hour', async () => {
    const { owner, crew } = await chatPair('rlr');
    for (let i = 0; i < 5; i++) {
      const r = await crew.client.from('user_reports').insert({ reporter_id: crew.id, reported_id: owner.id, reason: 'spam' });
      assert.equal(r.error, null, `report ${i}`);
      const s = await crew.client.from('support_messages').insert({ user_id: crew.id, body: `help ${i}`, created_at: '2000-01-01T00:00:00Z' });
      assert.equal(s.error, null, `support ${i}`);
    }
    const r6 = await crew.client.from('user_reports').insert({ reporter_id: crew.id, reported_id: owner.id, reason: 'spam' });
    assert.equal(r6.error?.code, 'PT429');
    const s6 = await crew.client.from('support_messages').insert({ user_id: crew.id, body: 'again' });
    assert.equal(s6.error?.code, 'PT429');
    // Others can still write, and server-side inserts are not limited.
    assert.equal((await owner.client.from('support_messages').insert({ user_id: owner.id, body: 'hi' })).error, null);
    assert.equal((await admin.from('support_messages').insert({ user_id: crew.id, body: 'from the server' })).error, null);
  });
});

// ---------------------------------------------------------------------------
// Hardening (2026-12-16): ID upload limits, helper access, job_owner
// ---------------------------------------------------------------------------
describe('Hardening', () => {
  test('ID documents must be an image or PDF up to 10 MB, checked by the server', async () => {
    const crew = await signUp('hdid', { role: 'CREW', name: 'Alex' });
    const up = (name, body, contentType) =>
      crew.client.storage.from('id-docs').upload(`${crew.id}/${name}`, new Blob([body], { type: contentType }), { contentType });
    assert.equal((await up('passport.jpg', 'x', 'image/jpeg')).error, null);
    assert.equal((await up('scan.pdf', '%PDF-1.4', 'application/pdf')).error, null);
    assert.equal((await up('phone.heic', 'x', 'image/heic')).error, null);
    assert.notEqual((await up('page.html', '<script>alert(1)</script>', 'text/html')).error, null);
    assert.notEqual((await up('logo.svg', '<svg/>', 'image/svg+xml')).error, null);
    const big = new Uint8Array(10 * 1024 * 1024 + 1);
    assert.notEqual((await up('huge.jpg', big, 'image/jpeg')).error, null);
  });

  test('visitors who are not signed in cannot call internal helpers', async () => {
    const owner = await ownerWithOpenJob('hdan');
    const anon = createClient(URL, ANON, opts);
    for (const [fn, args] of [
      ['job_owner', { p_job: owner.jobId }],
      ['current_user_role', {}],
      ['handle_new_user', {}],
      ['on_admin_inbox_item', {}],
    ]) {
      const { data, error } = await anon.rpc(fn, args);
      assert.notEqual(error, null, `${fn} should be refused`);
      assert.equal(data, null);
    }
    // Signing up still works (it runs handle_new_user as a trigger).
    const fresh = await signUp('hdnew', { role: 'CREW', name: 'New' });
    const { data: row } = await admin.from('users').select('role').eq('id', fresh.id).single();
    assert.equal(row.role, 'CREW');
  });

  test('job_owner only answers for jobs the caller can see', async () => {
    const owner = await ownerWithOpenJob('hdjo');
    const crew = await applicantOf(owner, 'hdjoc');
    const stranger = await signUp('hdjos', { role: 'CREW', name: 'Stranger' });
    const ownerOf = async (who) => (await who.client.rpc('job_owner', { p_job: owner.jobId })).data;
    // Open job: anyone signed in can find who to message.
    assert.equal(await ownerOf(stranger), owner.id);
    // Once it's no longer open, only applicants and the employer's team get an answer.
    await admin.from('jobs').update({ status: 'CLOSED' }).eq('id', owner.jobId);
    assert.equal(await ownerOf(stranger), null);
    assert.equal(await ownerOf(crew), owner.id);
    assert.equal(await ownerOf(owner), owner.id);
  });
});
