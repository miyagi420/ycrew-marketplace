import { expect, type Page, test } from '@playwright/test';

// Crew privacy controls must do what they say. Runs against the local web
// build + local Supabase stack (see playwright.config.ts).

const tools = (page: Page) => ({
  tid: (id: string) => page.getByTestId(id).filter({ visible: true }).first(),
  txt: (s: string) => page.getByText(s, { exact: true }).filter({ visible: true }).first(),
});

const signUpCrew = async (page: Page, name: string) => {
  const { tid } = tools(page);
  await page.goto('/sign-up');
  await tid('role-CREW').click();
  await tid('onboarding-next').click();
  await tid('name').fill(name);
  await tid('email').fill(`yachtly.e2e.crew.${Date.now()}.${Math.random().toString(36).slice(2, 8)}@gmail.com`);
  await tid('password').fill('Passw0rd!');
  await tid('age').click();
  await tid('submit').click();
  await expect(tid('open-filters')).toBeVisible();
};

test('location sharing starts off, and "Remove location" removes it', async ({ page }) => {
  const { tid, txt } = tools(page);
  await signUpCrew(page, 'E2E Location');
  const openProfile = async () => {
    await page.goto('/profile');
    await expect(tid('profile-name')).toHaveValue('E2E Location');
  };
  const save = async () => {
    await tid('save-profile').click();
    await expect(txt('Profile saved')).toBeVisible();
  };

  await openProfile();
  await expect(tid('share-location')).toHaveAttribute('aria-checked', 'false');
  await tid('port-picker').click();
  await tid('port-search').fill('Antibes');
  await tid('port-option').click();
  await tid('share-location').click();
  await save();

  await openProfile();
  await expect(tid('port-picker')).toContainText('Antibes');
  await expect(tid('share-location')).toHaveAttribute('aria-checked', 'true');

  await txt('Remove location').click();
  await save();
  await openProfile();
  await expect(tid('port-picker')).toContainText('Choose a port');
  await expect(tid('share-location')).toHaveAttribute('aria-checked', 'false');
});

test('an ID document can be uploaded, and replaced by a new one', async ({ page }) => {
  const { tid, txt } = tools(page);
  await signUpCrew(page, 'E2E Identity');
  await page.goto('/id-verification');
  for (const name of ['first.jpg', 'second.jpg']) {
    const chooser = page.waitForEvent('filechooser');
    // The request is recorded only after the file itself was stored.
    const recorded = page.waitForResponse(
      (r) => r.url().includes('/rest/v1/verifications') && r.request().method() === 'POST',
    );
    await tid('id-consent').click();
    await tid('upload-id').click();
    await (await chooser).setFiles({ name, mimeType: 'image/jpeg', buffer: Buffer.from(name) });
    expect((await recorded).ok()).toBe(true);
    await expect(txt("Submitted. We'll review it shortly.")).toBeVisible();
    await expect(tid('id-status')).toContainText('Under review');
    await expect(page.getByText('Upload failed', { exact: false })).toHaveCount(0);
  }
});
