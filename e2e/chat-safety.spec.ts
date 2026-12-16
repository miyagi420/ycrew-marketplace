import { createClient } from '@supabase/supabase-js';
import { expect, type Page, test } from '@playwright/test';

// Block and report in chat, and the admin inbox. Runs against the local web
// build + local Supabase stack (see playwright.config.ts).

const URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? 'http://127.0.0.1:54321';
if (!/^https?:\/\/(127\.0\.0\.1|localhost)/.test(URL)) throw new Error('E2E tests must run against a LOCAL Supabase stack');
// Local-only well-known keys (same as tests/security).
const ANON =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const SERVICE =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';
const PW = 'Passw0rd!';
const opts = { auth: { autoRefreshToken: false, persistSession: false } };

async function account(role: 'CREW' | 'OWNER', name: string) {
  const email = `yachtly.e2e.safety.${role.toLowerCase()}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}@gmail.com`;
  const client = createClient(URL, ANON, opts);
  const { data, error } = await client.auth.signUp({ email, password: PW, options: { data: { role, name } } });
  if (error || !data.user) throw error ?? new Error('no user');
  return { client, id: data.user.id, email };
}

/** An employer with an open job, and a crew member who applied and wrote first. */
async function conversation() {
  const owner = await account('OWNER', 'E2E Skipper');
  const { data: org } = await owner.client.rpc('create_owner_org', { p_name: 'E2E Safety Yachts' });
  const { data: job } = await owner.client
    .from('jobs')
    .insert({ owner_org_id: org!.id, title: 'Deckhand', role: 'Deckhand', start_date: '2030-05-01', status: 'OPEN' })
    .select('id')
    .single();
  const crew = await account('CREW', 'E2E Sailor');
  const applied = await crew.client.from('applications').insert({ job_id: job!.id, crew_user_id: crew.id });
  if (applied.error) throw applied.error;
  const thread = [crew.id, owner.id].sort().join('_');
  await owner.client.from('messages').insert({ thread_id: thread, sender_id: owner.id, receiver_id: crew.id, body: 'Pay a fee first' });
  return { owner, crew };
}

const tools = (page: Page) => ({
  tid: (id: string) => page.getByTestId(id).filter({ visible: true }).first(),
  txt: (s: string) => page.getByText(s, { exact: true }).filter({ visible: true }).first(),
});

async function signIn(page: Page, email: string) {
  const { tid } = tools(page);
  await page.goto('/sign-in');
  await tid('signin-email').fill(email);
  await tid('signin-password').fill(PW);
  await tid('signin-submit').click();
}

test('crew can report and block an employer in chat; an admin sees the report', async ({ page }) => {
  const { tid, txt } = tools(page);
  const { owner, crew } = await conversation();
  // Unique per run, so reports left over from earlier runs can't match.
  const detailsText = `Asked me to pay to be hired ${Date.now()}`;

  await signIn(page, crew.email);
  await expect(tid('open-filters')).toBeVisible();
  await page.goto(`/chat/${owner.id}`);
  await expect(txt('Pay a fee first')).toBeVisible();

  // Report: a reason is required.
  await tid('chat-options').click();
  await tid('chat-report').click();
  await tid('report-send').click();
  await expect(txt('Choose a reason.')).toBeVisible();
  await tid('report-reason-scam').click();
  await tid('report-details').fill(detailsText);
  await tid('report-send').click();
  await expect(txt("Thanks. We'll review your report.")).toBeVisible();

  // Block: confirmed with a second tap; the composer is replaced.
  await tid('chat-options').click();
  await tid('chat-block').click();
  await expect(txt('Tap Block again to confirm. Neither of you will be able to send messages.')).toBeVisible();
  await tid('chat-block').click();
  await expect(tid('chat-blocked')).toBeVisible();
  await expect(page.getByTestId('chat-input')).toHaveCount(0);

  // The employer can no longer write to them.
  const thread = [crew.id, owner.id].sort().join('_');
  const blocked = await owner.client
    .from('messages')
    .insert({ thread_id: thread, sender_id: owner.id, receiver_id: crew.id, body: 'Hello?' });
  expect(blocked.error).not.toBeNull();

  // Unblock brings the composer back.
  await tid('chat-unblock').click();
  await expect(tid('chat-input')).toBeVisible();

  // An admin sees the report in the inbox and closes it.
  const reviewer = await account('CREW', 'E2E Admin');
  const service = createClient(URL, SERVICE, opts);
  const promote = await service.from('users').update({ role: 'ADMIN' }).eq('id', reviewer.id);
  expect(promote.error).toBeNull();
  await page.goto('/account');
  await txt('Log Out').click();
  await signIn(page, reviewer.email);
  await tid('admin-tab-reports').click();
  const card = page.getByTestId('report-item').filter({ hasText: detailsText });
  await expect(card).toBeVisible();
  await expect(card).toContainText('Scam or asking for money');
  await expect(card).toContainText('E2E Sailor');
  await card.getByTestId('inbox-close').click();
  await expect(card).toHaveCount(0);
});

test('sending too many messages too fast shows a clear message and keeps the text', async ({ page }) => {
  const { tid, txt } = tools(page);
  const { owner, crew } = await conversation();
  const thread = [crew.id, owner.id].sort().join('_');
  for (let i = 0; i < 20; i++) {
    const r = await crew.client.from('messages').insert({ thread_id: thread, sender_id: crew.id, receiver_id: owner.id, body: `quick ${i}` });
    expect(r.error).toBeNull();
  }
  await signIn(page, crew.email);
  await expect(tid('open-filters')).toBeVisible();
  await page.goto(`/chat/${owner.id}`);
  await expect(txt('quick 19')).toBeVisible();
  await tid('chat-input').fill('One more');
  await tid('chat-send').click();
  await expect(txt("You've sent a lot in a short time. Please wait a few minutes and try again.")).toBeVisible();
  await expect(tid('chat-input')).toHaveValue('One more');
});

test('a Contact Us message reaches the admin support inbox', async ({ page }) => {
  const { tid } = tools(page);
  const crew = await account('CREW', 'E2E Helpme');
  const body = `Cannot upload my CV ${Date.now()}`;
  const sent = await crew.client.from('support_messages').insert({ user_id: crew.id, subject: 'CV', body });
  expect(sent.error).toBeNull();

  const reviewer = await account('CREW', 'E2E Admin');
  await createClient(URL, SERVICE, opts).from('users').update({ role: 'ADMIN' }).eq('id', reviewer.id);
  await signIn(page, reviewer.email);
  await tid('admin-tab-support').click();
  const card = page.getByTestId('support-item').filter({ hasText: body });
  await expect(card).toBeVisible();
  await expect(card).toContainText(crew.email);
});
