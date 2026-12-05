import { expect, test } from '@playwright/test';

// Full vertical-slice smoke: owner posts a job, crew signs up and applies.
// Runs against the local web build + local Supabase stack.
//
// Expo Router keeps prior screens mounted (hidden) in the DOM, so labels and
// testIDs can resolve to multiple nodes — always scope to the visible one.
test('owner posts a job and a crew member applies', async ({ page }) => {
  const tid = (id: string) => page.getByTestId(id).filter({ visible: true }).first();
  const txt = (s: string) => page.getByText(s).filter({ visible: true }).first();

  // Supabase rejects domains without MX records (example.com, *.test), so use a
  // real-MX domain. Confirmation is off, so no mail is actually sent.
  const stamp = Date.now();
  const ownerEmail = `yachtly.e2e.owner.${stamp}@gmail.com`;
  const crewEmail = `yachtly.e2e.crew.${stamp}@gmail.com`;
  const jobTitle = `E2E Deckhand ${stamp}`;

  const fillSignup = async (name: string, email: string) => {
    // Step 1: role (chosen by the caller) -> Step 2: account.
    await tid('onboarding-next').click();
    await tid('name').fill(name);
    await tid('email').fill(email);
    await tid('password').fill('Passw0rd!');
    await tid('age').click();
    await tid('submit').click();
  };

  // --- Owner signs up and posts a job ---
  await page.goto('/');
  await tid('cta-signup').click();
  await tid('role-OWNER').click();
  await fillSignup('E2E Owner', ownerEmail);

  await txt('Post a job').click();
  await tid('job-title').fill(jobTitle);
  await tid('job-role').fill('Deckhand');
  await tid('job-start').fill('2030-07-01');
  await tid('publish').click();
  await expect(txt(jobTitle)).toBeVisible();

  // --- Owner signs out (group guard sends us to Sign in) ---
  await txt('Sign out').click();
  await expect(txt('No account? Sign up')).toBeVisible();

  // --- Crew signs up via the sign-up link, sees the job, applies ---
  await txt('No account? Sign up').click();
  await tid('role-CREW').click();
  await fillSignup('E2E Crew', crewEmail);

  await expect(txt(jobTitle)).toBeVisible();
  // Apply to THIS job's card (earlier runs leave other open jobs on the board).
  const card = page
    .getByTestId('job-card')
    .filter({ visible: true })
    .filter({ hasText: jobTitle });
  await card.getByTestId('apply').click();
  await expect(card.getByText('Applied')).toBeVisible();

  // --- Owner signs back in and shortlists the applicant (server state machine) ---
  await page.goto('/account');
  await txt('Log Out').click();
  await page.goto('/sign-in');
  await tid('signin-email').fill(ownerEmail);
  await tid('signin-password').fill('Passw0rd!');
  await tid('signin-submit').click();
  await expect(txt('Hiring desk')).toBeVisible();
  // Expo Router keeps the crew board mounted, so target the owner's own link.
  await txt('View candidates').click();
  await expect(txt('E2E Crew')).toBeVisible();
  await txt('Shortlist').click();
  await expect(txt('Shortlisted')).toBeVisible();
});
