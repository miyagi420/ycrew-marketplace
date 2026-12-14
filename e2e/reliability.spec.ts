import { expect, type Page, test } from '@playwright/test';

// Failures that used to blank the app or erase data. Runs against the local
// web build + local Supabase stack (see playwright.config.ts).

const tools = (page: Page) => ({
  tid: (id: string) => page.getByTestId(id).filter({ visible: true }).first(),
  txt: (s: string) => page.getByText(s, { exact: true }).filter({ visible: true }).first(),
});

const signUp = async (page: Page, role: 'CREW' | 'OWNER', name: string) => {
  const { tid } = tools(page);
  await page.goto('/sign-up');
  await tid(`role-${role}`).click();
  await tid('onboarding-next').click();
  await tid('name').fill(name);
  await tid('email').fill(`yachtly.e2e.${role.toLowerCase()}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}@gmail.com`);
  await tid('password').fill('Passw0rd!');
  await tid('age').click();
  await tid('submit').click();
};

/** Every read of `table` fails until the returned function is called. */
const breakReads = async (page: Page, table: string) => {
  const url = new RegExp(`/rest/v1/${table}\\?`);
  await page.route(url, (route) =>
    route.request().method() === 'GET' ? route.fulfill({ status: 503, json: { message: 'down' } }) : route.continue(),
  );
  return () => page.unroute(url);
};

test('messages can be opened again after visiting another tab', async ({ page }) => {
  const { txt } = tools(page);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await signUp(page, 'CREW', 'E2E Messages');
  for (let i = 0; i < 3; i += 1) {
    await txt('Messages').click();
    await expect(page).toHaveURL(/\/messages$/);
    await txt('Profile').click();
    await expect(page).toHaveURL(/\/account$/);
    await expect(txt('Log Out')).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test('a crew profile that did not load cannot be saved over', async ({ page }) => {
  const { tid, txt } = tools(page);
  await signUp(page, 'CREW', 'E2E Profile');
  await expect(tid('open-filters')).toBeVisible();

  await page.goto('/profile');
  await expect(tid('profile-name')).toHaveValue('E2E Profile');
  await tid('profile-bio').fill('Ten seasons in the Med');
  await tid('save-profile').click();
  await expect(txt('Profile saved')).toBeVisible();

  const restore = await breakReads(page, 'crew_profiles');
  await page.goto('/profile');
  await expect(tid('load-retry')).toBeVisible();
  await expect(page.getByTestId('save-profile')).toHaveCount(0);

  await restore();
  await tid('load-retry').click();
  await expect(tid('profile-bio')).toHaveValue('Ten seasons in the Med');
  await expect(tid('save-profile')).toBeVisible();
});

test('a vessel or job that did not load cannot be saved over', async ({ page }) => {
  const { tid, txt } = tools(page);
  await signUp(page, 'OWNER', 'E2E Forms');
  await tid('home-vessels').click();
  await tid('vessel-name').fill('E2E Forms Vessel');
  await tid('vessel-type-Motor Yacht').click();
  await tid('vessel-length').fill('45');
  await tid('save-vessel').click();
  await expect(page).toHaveURL(/\/vessel\/[0-9a-f-]{36}/);
  const vesselId = page.url().match(/vessel\/([0-9a-f-]{36})/)![1];

  let restore = await breakReads(page, 'vessels');
  await page.goto(`/vessel-edit?id=${vesselId}`);
  await expect(tid('load-retry')).toBeVisible();
  await expect(page.getByTestId('save-vessel')).toHaveCount(0);
  await restore();
  await tid('load-retry').click();
  await expect(tid('vessel-length')).toHaveValue('45');

  await page.goto('/post-job');
  await tid('position-deckhand').click();
  await tid('job-title').fill('E2E Forms Job');
  await tid('job-start').fill('2030-07-01');
  const created = page.waitForResponse((r) => /\/rest\/v1\/jobs\?/.test(r.url()) && r.request().method() === 'POST');
  await tid('publish').click();
  const jobId = (await (await created).json()).id;
  await expect(txt('E2E Forms Job')).toBeVisible();

  restore = await breakReads(page, 'jobs');
  await page.goto(`/post-job?id=${jobId}`);
  await expect(tid('load-retry')).toBeVisible();
  await expect(page.getByTestId('job-title')).toHaveCount(0);
  await restore();
  await tid('load-retry').click();
  await expect(tid('job-title')).toHaveValue('E2E Forms Job');

  // Without the vessel's crew plan, saving would unlink the job from it.
  restore = await breakReads(page, 'vessel_crew_slots');
  await page.goto(`/post-job?vessel=${vesselId}`);
  await tid('position-deckhand').click();
  await tid('job-title').fill('E2E Forms Vessel Job');
  await tid('job-start').fill('2030-07-01');
  await tid('publish').click();
  await expect(txt("Couldn't load this. Check your connection and try again.")).toBeVisible();
  await expect(page).toHaveURL(/post-job/);
  await restore();
  await expect(async () => {
    await tid('publish').click({ timeout: 1000 });
    await expect(page).toHaveURL(/\/vessel\//, { timeout: 2000 });
  }).toPass();
});

test('a screen that crashes shows a message and a way back', async ({ page }) => {
  const { tid, txt } = tools(page);
  await signUp(page, 'OWNER', 'E2E Crash');
  await tid('home-vessels').click();
  await tid('vessel-name').fill('E2E Crash Vessel');
  await tid('vessel-type-Motor Yacht').click();
  await tid('save-vessel').click();
  await expect(page).toHaveURL(/\/vessel\/[0-9a-f-]{36}/);

  // A name that is not text makes the vessel card throw while drawing.
  const url = /\/rest\/v1\/vessels\?/;
  await page.route(url, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: (await response.json()).map((v: object) => ({ ...v, name: { broken: true } })) });
  });
  await page.goto('/boats');
  await expect(tid('crash-screen')).toContainText('Something went wrong');
  await page.unroute(url);
  await tid('crash-back').click();
  await expect(txt('Hiring desk')).toBeVisible();
});
