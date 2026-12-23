import { expect, test } from '@playwright/test';
import { ADMIN_LOGIN_VALUE } from './fixtures/data.mjs';

// The login route allows five attempts per client address (refilling slowly), so this
// file makes exactly one failed and one successful attempt. The seed empties the limit.
test('a wrong password shows an error and stays on the login page', async ({ page }) => {
  await page.goto('/admin/login');
  // Typing before React hydrates the form loses the value, so wait for the page's scripts to settle.
  await page.waitForLoadState('networkidle');

  await page.getByPlaceholder('••••••••').fill(`${ADMIN_LOGIN_VALUE}-wrong`);
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith('/api/admin/login') && r.request().method() === 'POST'),
    page.getByRole('button', { name: 'Log in' }).click(),
  ]);

  expect(response.status()).toBe(401);
  await expect(page.getByText('Invalid password')).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/login$/);
  await expect(page.getByRole('button', { name: 'Log in' })).toBeEnabled();
});

// The server runs in production mode, so the session cookie is `Secure`. Browsers accept that on
// http://localhost; if one stopped doing so, every admin page would bounce back to the login form.
test('the right password opens the admin pages with a Secure session cookie', async ({ page, context }) => {
  test.skip(Boolean(process.env.PLAYWRIGHT_BASE_URL), 'the password of another server is not the test value');
  await page.goto('/admin/login');
  await page.waitForLoadState('networkidle');

  await page.getByPlaceholder('••••••••').fill(ADMIN_LOGIN_VALUE);
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith('/api/admin/login') && r.request().method() === 'POST'),
    page.getByRole('button', { name: 'Log in' }).click(),
  ]);
  expect(response.status()).toBe(200);
  const session = (await context.cookies()).find((cookie) => cookie.name === 'admin_session');
  expect(session).toMatchObject({ secure: true, httpOnly: true });

  await page.goto('/admin/comments');
  await expect(page).toHaveURL(/\/admin\/comments$/);
});
