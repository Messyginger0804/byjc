import { SignJWT } from 'jose';

/**
 * Cookie header of an admin session of the throwaway test server, without a login. The key is the random one that
 * playwright.config.mjs makes for each run; a server at PLAYWRIGHT_BASE_URL is never signed for.
 */
export async function adminCookie() {
  if (process.env.PLAYWRIGHT_BASE_URL) throw new Error('No admin session is signed for a server at PLAYWRIGHT_BASE_URL.');
  const key = process.env.E2E_ADMIN_JWT_SECRET;
  if (!key) throw new Error('E2E_ADMIN_JWT_SECRET is not set; playwright.config.mjs sets it.');
  const token = await new SignJWT({ role: 'admin' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('10m')
    .sign(new TextEncoder().encode(key));
  return `admin_session=${token}`;
}
