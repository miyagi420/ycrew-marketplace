import { expect, test } from '@playwright/test';

// Register vessel -> define crew requirements -> publish vacancy -> receive an application.
// Runs against the local web build + local Supabase stack (see playwright.config.ts).
test('employer plans a vessel crew, publishes a vacancy and receives an application', async ({ page }) => {
  const tid = (id: string) => page.getByTestId(id).filter({ visible: true }).first();
  const txt = (s: string) => page.getByText(s).filter({ visible: true }).first();

  const stamp = Date.now();
  const ownerEmail = `yachtly.e2e.vowner.${stamp}@gmail.com`;
  const crewEmail = `yachtly.e2e.vcrew.${stamp}@gmail.com`;
  const vesselName = `E2E Serenity ${stamp}`;
  const vacancyTitle = `Deckhand · ${vesselName}`;

  const fillSignup = async (name: string, email: string) => {
    await tid('onboarding-next').click();
    await tid('name').fill(name);
    await tid('email').fill(email);
    await tid('password').fill('Passw0rd!');
    await tid('age').click();
    await tid('submit').click();
  };

  // --- Employer signs up and registers a vessel ---
  await page.goto('/');
  await tid('cta-signup').click();
  await tid('role-OWNER').click();
  await fillSignup('E2E Captain', ownerEmail);

  await tid('home-vessels').click();
  await tid('vessel-name').fill(vesselName);
  await tid('vessel-type-Motor Yacht').click();
  await tid('vessel-operation-day_charter').click();
  await tid('vessel-length').fill('45');
  await tid('vessel-max-crew').fill('8');
  await tid('save-vessel').click();

  // --- Crew requirements: 2 deckhands (1 on board) + 1 chef ---
  await expect(txt(vesselName)).toBeVisible();
  await tid('add-position-deckhand').click();
  await tid('add-position').click();
  await tid('needed-0-plus').click();
  await tid('onboard-0-plus').click();
  await tid('add-position-chef').click();
  await tid('add-position').click();
  await tid('save-requirements').click();
  await expect(txt('Crew plan saved')).toBeVisible();
  await expect(tid('stat-required')).toContainText('3');
  await expect(tid('stat-onboard')).toContainText('1');
  await expect(tid('stat-open')).toContainText('2');
  await expect(tid('stat-capacity')).toContainText('1/8');

  // --- Publish the deckhand vacancy from the vessel ---
  await page.getByTestId('open-position').filter({ visible: true }).filter({ hasText: 'Deckhand' }).getByTestId('publish-vacancy').click();
  await tid('job-start').fill('2030-07-01');
  await tid('job-min-exp').fill('1');
  // Suggested certificates for a deckhand are offered; ask for two of them.
  await tid('cert-STCW').click();
  await tid('cert-POWERBOAT_L2').click();
  await tid('publish').click();
  await expect(txt('Live · 0 applicants')).toBeVisible();

  await page.goto('/account');
  await txt('Log Out').click();

  // --- Crew signs up, filters by position and applies ---
  await page.goto('/sign-up');
  await tid('role-CREW').click();
  await fillSignup('E2E Deckhand', crewEmail);
  await tid('open-filters').click();
  await tid('filter-position-deckhand').click();
  await tid('filter-vessel-Motor Yacht').click();
  await tid('filter-operation-day_charter').click();
  await tid('apply-filters').click();
  const card = page.getByTestId('job-card').filter({ visible: true }).filter({ hasText: vacancyTitle });
  await expect(card).toBeVisible();
  await expect(card).toContainText('Day charter');
  // The board reloads when other jobs change (other tests run in parallel), which
  // can move the card under the pointer; tap again if the job didn't open.
  await expect(async () => {
    await card.getByText('Details').click();
    await expect(page).toHaveURL(/\/listing\//, { timeout: 3000 });
  }).toPass({ timeout: 20000 });
  await expect(txt('RYA Powerboat Level 2 (tender)')).toBeVisible();
  await expect(txt('1 year')).toBeVisible();
  await tid('listing-apply').click();
  await expect(txt('Withdraw application')).toBeVisible();

  // --- Employer sees the application on the vessel and opens the applicant ---
  await page.goto('/account');
  await txt('Log Out').click();
  await page.goto('/sign-in');
  await tid('signin-email').fill(ownerEmail);
  await tid('signin-password').fill('Passw0rd!');
  await tid('signin-submit').click();
  await expect(txt('Hiring desk')).toBeVisible();
  await tid('home-vessels').click();
  await page.getByTestId('vessel-card').filter({ visible: true }).filter({ hasText: vesselName }).click();
  await txt('Live · 1 applicant').click();
  await expect(txt('E2E Deckhand')).toBeVisible();
  await tid('view-applicant').click();
  await expect(tid('applicant-cv')).toContainText('No CV uploaded');
  await tid('move-SHORTLISTED').click();
  await expect(txt('Shortlisted')).toBeVisible();
});
