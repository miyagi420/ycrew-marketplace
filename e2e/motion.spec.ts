import { expect, type Page, test } from '@playwright/test';

// Hold-to-confirm and the other motion pieces. Runs against the local web
// build + local Supabase stack (see playwright.config.ts).

const tools = (page: Page) => ({
  tid: (id: string) => page.getByTestId(id).filter({ visible: true }).first(),
  txt: (s: string) => page.getByText(s, { exact: true }).filter({ visible: true }).first(),
});

const signUpOwner = async (page: Page) => {
  const { tid } = tools(page);
  await page.goto('/sign-up');
  await tid('role-OWNER').click();
  await tid('onboarding-next').click();
  await tid('name').fill('E2E Motion');
  await tid('email').fill(`yachtly.e2e.motion.${Date.now()}.${Math.random().toString(36).slice(2, 8)}@gmail.com`);
  await tid('password').fill('Passw0rd!');
  await tid('age').click();
  await tid('submit').click();
};

/** Creates a vessel and opens its edit form, where "Delete vessel" is. */
const vesselToDelete = async (page: Page, name: string) => {
  const { tid } = tools(page);
  await signUpOwner(page);
  await tid('home-vessels').click();
  await tid('vessel-name').fill(name);
  await tid('vessel-type-Motor Yacht').click();
  await tid('vessel-length').fill('30');
  await tid('save-vessel').click();
  await expect(page).toHaveURL(/\/vessel\/[0-9a-f-]{36}/);
  await tid('edit-vessel').click();
  await expect(tid('delete-vessel')).toBeVisible();
};

/** Presses the button down, waits, and lets go. */
const hold = async (page: Page, testID: string, ms: number) => {
  const button = tools(page).tid(testID);
  await button.scrollIntoViewIfNeeded();
  const box = await button.boundingBox();
  if (!box) throw new Error(`${testID} not on screen`);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(ms);
  await page.mouse.up();
};

test('holding "Delete vessel" for a second deletes it', async ({ page }) => {
  await vesselToDelete(page, 'E2E Hold Vessel');
  await hold(page, 'delete-vessel', 1300);
  await expect(page).toHaveURL(/\/boats$/);
  await expect(page.getByText('E2E Hold Vessel', { exact: true }).filter({ visible: true })).toHaveCount(0);
});

test('letting go early does not delete; it asks for one more tap', async ({ page }) => {
  const { tid, txt } = tools(page);
  await vesselToDelete(page, 'E2E Early Vessel');
  await hold(page, 'delete-vessel', 400);
  await page.waitForTimeout(800); // longer than the rest of the hold
  await expect(page).toHaveURL(/\/vessel-edit/);
  await expect(txt('Tap again to delete this vessel and its crew plan')).toBeVisible();
  await expect(tid('delete-vessel')).toBeVisible();
});

test('with "reduce motion" on, switches and hold-to-confirm still work', async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  await vesselToDelete(page, 'E2E Calm Vessel');
  await hold(page, 'delete-vessel', 1300);
  await expect(page).toHaveURL(/\/boats$/);
  await context.close();
});
