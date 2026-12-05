import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { defineConfig, devices } from '@playwright/test';

const PORT = 8082;

// The E2E test signs up real accounts, so it must only ever hit the LOCAL
// Supabase stack. `expo export` loads `.env.production` before `.env`, so a
// plain local export targets production. Refuse to run against such a build.
// Build for E2E with:  set -a; . ./.env; set +a; npx expo export --platform web --clear
const bundleDir = join(process.cwd(), 'dist', '_expo', 'static', 'js', 'web');
if (existsSync(bundleDir)) {
  const bundle = readdirSync(bundleDir)
    .filter((f) => f.endsWith('.js'))
    .map((f) => readFileSync(join(bundleDir, f), 'utf8'))
    .join('\n');
  if (/https:\/\/[a-z0-9]+\.supabase\.co/.test(bundle) && !bundle.includes('127.0.0.1:54321')) {
    throw new Error(
      'dist/ points at a hosted Supabase project, not the local stack. ' +
        'Rebuild with the local env: set -a; . ./.env; set +a; npx expo export --platform web --clear',
    );
  }
}

export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    headless: true,
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'node scripts/serve-web.mjs',
    url: `http://localhost:${PORT}`,
    env: { PORT: String(PORT) },
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
