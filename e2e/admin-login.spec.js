import { expect, test } from '@playwright/test';
import { ADMIN_LOGIN_VALUE } from './fixtures/data.mjs';

// The login route allows five attempts per client address (refilling slowly), so this
// file makes exactly one failed attempt. It never submits the correct value.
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
