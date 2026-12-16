import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

// Legal pages, consent points and an automated accessibility scan (WCAG 2.2
// A/AA rules in axe-core). Runs against the local web build + local Supabase
// stack (see playwright.config.ts).

const tools = (page: Page) => ({
  tid: (id: string) => page.getByTestId(id).filter({ visible: true }).first(),
  txt: (s: string) => page.getByText(s, { exact: true }).filter({ visible: true }).first(),
});

/** Fails on any serious or critical WCAG 2.2 A/AA violation on the current page. */
async function expectAccessible(page: Page, where: string) {
  // Let entry animations settle so colours are measured at rest.
  await page.waitForTimeout(800);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    // Markers at the same port overlap by design; the list view shows the same jobs.
    .exclude('.maplibregl-marker')
    .analyze();
  const bad = violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
  expect(bad, `accessibility problems on ${where}`).toEqual([]);
}

test('public pages, legal pages and the sign-up form pass the accessibility scan', async ({ page }) => {
  const { tid } = tools(page);
  for (const path of ['/', '/sign-in', '/legal/privacy', '/legal/terms', '/legal/notice', '/forgot-password']) {
    await page.goto(path);
    await expectAccessible(page, path);
  }
  await page.goto('/sign-up');
  await expectAccessible(page, 'sign-up: role');
  await tid('role-CREW').click();
  await tid('onboarding-next').click();
  await expect(tid('age')).toBeVisible();
  await expectAccessible(page, 'sign-up: form');
});

test('the Legal Notice lists the operator details, and Terms cover refunds and applicable law', async ({ page }) => {
  const { tid, txt } = tools(page);
  await page.goto('/legal/notice');
  await expect(txt('Operator (name and address)')).toBeVisible();
  await expect(txt('hello@yachtly.app')).toBeVisible();
  await page.goto('/legal/terms');
  await expect(tid('legal-law')).toContainText('Applicable law and disputes');
  await expect(tid('legal-ip')).toBeVisible();
  await expect(tid('legal-prices')).toContainText('nothing to refund');
});

test('sign-up requires the age and Terms box; the ID upload asks for consent first', async ({ page }) => {
  const { tid, txt } = tools(page);
  await page.goto('/sign-up');
  await tid('role-CREW').click();
  await tid('onboarding-next').click();
  await tid('name').fill('E2E Consent');
  await tid('email').fill(`yachtly.e2e.consent.${Date.now()}.${Math.random().toString(36).slice(2, 8)}@gmail.com`);
  await tid('password').fill('Passw0rd!');
  await expect(tid('age')).toHaveAttribute('aria-checked', 'false');
  await tid('submit').click();
  await expect(page).toHaveURL(/sign-up/);
  await tid('age').click();
  await expect(tid('age')).toHaveAttribute('aria-checked', 'true');
  await tid('submit').click();
  await expect(tid('open-filters')).toBeVisible();

  await page.goto('/id-verification');
  await expect(tid('id-consent')).toHaveAttribute('aria-checked', 'false');
  let picked = false;
  page.on('filechooser', () => (picked = true));
  await tid('upload-id').click();
  await expect(txt('Tick the box to agree before you upload.')).toBeVisible();
  expect(picked).toBe(false);
  await expectAccessible(page, 'id-verification');

  for (const path of ['/contact', '/account', '/messages', '/applications']) {
    await page.goto(path);
    await expectAccessible(page, path);
  }
  await page.goto('/');
  await expect(tid('open-filters')).toBeVisible();
  await expectAccessible(page, 'crew home');
});
