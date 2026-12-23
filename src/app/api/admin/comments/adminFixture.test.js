import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { verifyAdminToken } from '@/lib/adminAuth';
import { adminCookie } from '../../../../../e2e/fixtures/admin.mjs';

const loadConfig = async () => (await import('../../../../../playwright.config.mjs')).default;

// Compared with toBe(true), so that a failure does not print a key.
beforeEach(() => {
  vi.resetModules();
  // Stubbed, so that what the config puts into the environment is taken back.
  for (const name of ['PLAYWRIGHT_BASE_URL', 'E2E_ADMIN_JWT_SECRET', 'E2E_BLOG_API_SECRET', 'ADMIN_JWT_SECRET']) vi.stubEnv(name, '');
});
afterEach(() => vi.unstubAllEnvs());

describe('the admin session of the browser tests', () => {
  it('is signed with the key that the config gives the test server, a new one for each run', async () => {
    const { webServer } = await loadConfig();
    const key = webServer.env.ADMIN_JWT_SECRET;
    expect(/^[0-9a-f]{64}$/.test(key)).toBe(true);
    expect(process.env.E2E_ADMIN_JWT_SECRET === key).toBe(true);
    vi.stubEnv('ADMIN_JWT_SECRET', key);
    const [name, token] = (await adminCookie()).split('=');
    expect(name).toBe('admin_session');
    expect((await verifyAdminToken(token)).role).toBe('admin');

    vi.resetModules();
    vi.stubEnv('E2E_ADMIN_JWT_SECRET', '');
    expect((await loadConfig()).webServer.env.ADMIN_JWT_SECRET === key).toBe(false);
  });

  it('is refused for a server at PLAYWRIGHT_BASE_URL, for which the config makes no key', async () => {
    vi.stubEnv('PLAYWRIGHT_BASE_URL', 'https://example.test');
    expect((await loadConfig()).webServer).toBeUndefined();
    expect(process.env.E2E_ADMIN_JWT_SECRET === '').toBe(true);
    await expect(adminCookie()).rejects.toThrow('PLAYWRIGHT_BASE_URL');
    vi.stubEnv('E2E_ADMIN_JWT_SECRET', 'left over in the shell');
    await expect(adminCookie()).rejects.toThrow('PLAYWRIGHT_BASE_URL');
  });

  it('is refused without a key', async () => {
    await expect(adminCookie()).rejects.toThrow('E2E_ADMIN_JWT_SECRET is not set');
  });
});
