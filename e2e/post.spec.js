import { expect, test } from '@playwright/test';
import { CODE_POST, UNPUBLISHED_POST } from './fixtures/data.mjs';

test('a published post renders its title, body text and code block', async ({ page }) => {
  const response = await page.goto(`/blogs/${CODE_POST.slug}`);
  expect(response.status()).toBe(200);

  await expect(page.getByRole('heading', { level: 1, name: CODE_POST.title })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(CODE_POST.bodyText)).toBeVisible();
  await expect(page.locator('pre code').filter({ hasText: CODE_POST.codeText })).toBeVisible();
});

// The post page streams behind a loading boundary, so the HTTP status for a missing or
// unpublished post is 200 even though the page shown is the not-found page. This checks
// what a visitor sees; the status code is not asserted.
test('an unpublished post shows the not-found page and none of its content', async ({ page }) => {
  await page.goto(`/blogs/${UNPUBLISHED_POST.slug}`);
  // First visit compiles the route in dev, so allow extra time for the page to appear.
  await expect(page.getByRole('heading', { level: 1, name: '404' })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('heading', { level: 2, name: 'Page Not Found' })).toBeVisible();
  await expect(page.getByText(UNPUBLISHED_POST.title)).toHaveCount(0);
  await expect(page.getByText(UNPUBLISHED_POST.description)).toHaveCount(0);
});
