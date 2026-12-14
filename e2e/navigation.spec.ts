import { expect, type Page, test } from '@playwright/test';

// Moving between the bottom tabs. Runs against the local web build + local
// Supabase stack (see playwright.config.ts).
const tid = (page: Page, id: string) => page.getByTestId(id).filter({ visible: true }).first();

async function signUpCrew(page: Page, name: string) {
  await page.goto('/sign-up');
  await tid(page, 'role-CREW').click();
  await tid(page, 'onboarding-next').click();
  await tid(page, 'name').fill(name);
  await tid(page, 'email').fill(`yachtly.e2e.nav.${Date.now()}@gmail.com`);
  await tid(page, 'password').fill('Passw0rd!');
  await tid(page, 'age').click();
  await tid(page, 'submit').click();
  await expect(tid(page, 'job-search')).toBeVisible();
}

const inbox = (page: Page) => page.getByText('No messages yet').filter({ visible: true }).first();

test('opening Messages again after another tab keeps the app running', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await signUpCrew(page, 'E2E Tabs');

  for (let visit = 0; visit < 3; visit++) {
    await tid(page, 'tab-messages').click();
    await expect(inbox(page)).toBeVisible();
    await tid(page, 'tab-account').click();
    await expect(page.getByText('Log Out').filter({ visible: true }).first()).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test('switching tabs does not pile up hidden screens, and Back returns to the home tab', async ({ page }) => {
  await signUpCrew(page, 'E2E Stack');
  const mountedBars = () => page.getByTestId('tab-account').count();

  for (let round = 0; round < 3; round++) {
    await tid(page, 'tab-messages').click();
    await expect(inbox(page)).toBeVisible();
    await tid(page, 'tab-trips').click();
    await expect(page.getByText('Ready for your next position?').filter({ visible: true }).first()).toBeVisible();
    await tid(page, 'tab-account').click();
    await expect(page.getByText('Log Out').filter({ visible: true }).first()).toBeVisible();
    // Only the home tab and the open tab stay mounted.
    await expect.poll(mountedBars).toBeLessThanOrEqual(2);
  }

  await page.goBack();
  await expect(tid(page, 'job-search')).toBeVisible();

  await tid(page, 'tab-messages').click();
  await expect(inbox(page)).toBeVisible();
  await tid(page, 'tab-browse').click();
  await expect(tid(page, 'job-search')).toBeVisible();
  // Tapping the tab you are on does nothing.
  await tid(page, 'tab-browse').click();
  await expect.poll(mountedBars).toBe(1);
});

test('a screen that breaks shows a way out instead of a blank page', async ({ page }) => {
  await signUpCrew(page, 'E2E Error');

  // Unexpected data from the server, so the inbox cannot be drawn.
  const badInbox = /\/rest\/v1\/messages\?select=sender_id/;
  await page.route(badInbox, (route) =>
    route.fulfill({
      json: [{ sender_id: 'a', receiver_id: 'b', body: { not: 'text' }, sent_at: '2030-01-01T00:00:00Z', read_at: null }],
    }),
  );
  await tid(page, 'tab-messages').click();
  await expect(tid(page, 'error-screen')).toBeVisible();
  await tid(page, 'error-home').click();
  await expect(tid(page, 'job-search')).toBeVisible();

  // Also when the broken screen is the one the page was opened on.
  await page.goto('/messages');
  await expect(tid(page, 'error-screen')).toBeVisible();
  await tid(page, 'error-home').click();
  await expect(tid(page, 'job-search')).toBeVisible();

  // Once the cause is gone, the screen works again without a reload.
  await page.unroute(badInbox);
  await tid(page, 'tab-messages').click();
  await expect(inbox(page)).toBeVisible();
});
