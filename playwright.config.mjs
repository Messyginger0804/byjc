import { defineConfig } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { ADMIN_LOGIN_VALUE } from './e2e/fixtures/data.mjs';

const port = Number(process.env.PLAYWRIGHT_PORT || 4173);
const localBaseUrl = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL || localBaseUrl,
    browserName: 'chromium',
  },
  webServer: process.env.PLAYWRIGHT_BASE_URL ? undefined : {
    command: `npm run dev -- -H 127.0.0.1 -p ${port}`,
    url: `${localBaseUrl}/api/health/live`,
    // Never adopt an unidentified server on this port; use PLAYWRIGHT_BASE_URL to target one explicitly.
    reuseExistingServer: false,
    env: {
      DATABASE_URL: process.env.DATABASE_URL || 'postgresql://byjc:byjc_dev@127.0.0.1:5432/byjc',
      // The app prefers POSTGRES_URL; keep it empty so tests only ever use DATABASE_URL.
      POSTGRES_URL: '',
      // Test-only values: the signing and API secrets are random per run, and the admin hash is
      // computed here from the value in e2e/fixtures/data.mjs, so nothing secret-looking is committed.
      ADMIN_JWT_SECRET: randomBytes(32).toString('hex'),
      BLOG_API_SECRET: randomBytes(32).toString('hex'),
      ADMIN_PASSWORD: bcrypt.hashSync(ADMIN_LOGIN_VALUE, 4),
    },
  },
});
