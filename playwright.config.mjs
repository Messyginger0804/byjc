import { defineConfig } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { ADMIN_LOGIN_VALUE } from './e2e/fixtures/data.mjs';

const port = Number(process.env.PLAYWRIGHT_PORT || 4173);
// `localhost`, not 127.0.0.1: the build writes this origin into the header links (scripts/e2e-server.mjs).
const localBaseUrl = `http://localhost:${port}`;

// Specs that write through the blog API need the server's secret. Playwright loads this file again in every
// worker, which inherits the environment, so the value is chosen once. Against PLAYWRIGHT_BASE_URL it is yours.
process.env.E2E_BLOG_API_SECRET ||= process.env.PLAYWRIGHT_BASE_URL
  ? process.env.BLOG_API_SECRET || ''
  : randomBytes(32).toString('hex');

// The same for the key that signs admin sessions: a spec that needs one signs it itself (e2e/fixtures/admin.mjs), so
// only the login specs spend the five login attempts. Never set against PLAYWRIGHT_BASE_URL.
if (!process.env.PLAYWRIGHT_BASE_URL) process.env.E2E_ADMIN_JWT_SECRET ||= randomBytes(32).toString('hex');

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL || localBaseUrl,
    browserName: 'chromium',
  },
  webServer: process.env.PLAYWRIGHT_BASE_URL ? undefined : {
    command: 'node scripts/e2e-server.mjs',
    url: `${localBaseUrl}/api/health/live`,
    // Never adopt an unidentified server on this port; use PLAYWRIGHT_BASE_URL to target one explicitly.
    reuseExistingServer: false,
    // The command runs `next build` first, unless E2E_SKIP_BUILD is set.
    timeout: 600_000,
    // Lets the script stop the server and remove its copy of the build.
    gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
    env: {
      PLAYWRIGHT_PORT: String(port),
      DATABASE_URL: process.env.DATABASE_URL || 'postgresql://byjc:byjc_dev@127.0.0.1:5432/byjc',
      // The app prefers POSTGRES_URL; keep it empty so tests only ever use DATABASE_URL.
      POSTGRES_URL: '',
      // Test-only values: the signing and API secrets are random per run, and the admin hash is
      // computed here from the value in e2e/fixtures/data.mjs, so nothing secret-looking is committed.
      ADMIN_JWT_SECRET: process.env.E2E_ADMIN_JWT_SECRET,
      BLOG_API_SECRET: process.env.E2E_BLOG_API_SECRET,
      ADMIN_PASSWORD: bcrypt.hashSync(ADMIN_LOGIN_VALUE, 4),
    },
  },
});
