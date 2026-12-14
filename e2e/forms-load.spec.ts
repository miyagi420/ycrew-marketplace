import { expect, type Page, test } from '@playwright/test';

// Edit forms whose data did not load must not be saved over what is stored.
// Runs against the local web build + local Supabase stack (see playwright.config.ts).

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
