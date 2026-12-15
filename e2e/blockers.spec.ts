import { expect, type Page, test } from '@playwright/test';

// Poor signal, deleting a vessel with a vacancy, and the company form.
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

test('no signal at start-up shows a way to retry, and recovers on its own', async ({ page }) => {
  const { tid } = tools(page);
  await signUp(page, 'CREW', 'E2E Signal');
  await expect(tid('open-filters')).toBeVisible();

  let restore = await breakReads(page, 'users');
  await page.reload();
  await expect(tid('role-failed')).toBeVisible();
  await expect(tid('role-sign-out')).toBeVisible();
  await restore();
  await expect(tid('open-filters')).toBeVisible({ timeout: 15_000 });

  restore = await breakReads(page, 'users');
  await page.reload();
  await expect(tid('role-failed')).toBeVisible();
  await restore();
  await tid('role-retry').click();
  await expect(tid('open-filters')).toBeVisible({ timeout: 5_000 });
});

test('a vessel with a vacancy from its crew plan can be deleted', async ({ page }) => {
  const { tid, txt } = tools(page);
  await signUp(page, 'OWNER', 'E2E Delete');
  await tid('home-vessels').click();
  await tid('vessel-name').fill('E2E Delete Vessel');
  await tid('vessel-type-Motor Yacht').click();
  await tid('vessel-length').fill('40');
  await tid('save-vessel').click();
  await expect(page).toHaveURL(/\/vessel\/[0-9a-f-]{36}/);

  await tid('add-position-deckhand').click();
  await tid('add-position').click();
  await tid('save-requirements').click();
  await expect(txt('Crew plan saved')).toBeVisible();
  await page.getByTestId('open-position').filter({ visible: true }).getByTestId('publish-vacancy').click();
  await tid('job-start').fill('2030-07-01');
  await tid('publish').click();
  await expect(page.getByText('Live · 0 applicants').filter({ visible: true }).first()).toBeVisible();

  await tid('edit-vessel').click();
  await tid('delete-vessel').click();
  await tid('delete-vessel').click();
  await expect(page).toHaveURL(/\/boats$/);
  await expect(page.getByText('E2E Delete Vessel', { exact: true }).filter({ visible: true })).toHaveCount(0);
});

test('a company that did not load cannot be saved over', async ({ page }) => {
  const { tid, txt } = tools(page);
  await signUp(page, 'OWNER', 'E2E Company');
  await expect(tid('home-vessels')).toBeVisible();
  await page.goto('/company');
  await tid('company-name').fill('E2E Company Ltd');
  await tid('save-company').click();
  await expect(txt('Saved')).toBeVisible();

  const restore = await breakReads(page, 'owner_org_members');
  await page.goto('/company');
  await expect(tid('load-retry')).toBeVisible();
  await expect(page.getByTestId('save-company')).toHaveCount(0);
  await restore();
  await tid('load-retry').click();
  await expect(tid('company-name')).toHaveValue('E2E Company Ltd');
});
