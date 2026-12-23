import { expect, test } from '@playwright/test';
import { COMMENTED_POST, MANY_COMMENTS, RICH_POST } from './fixtures/data.mjs';
import { createScheduledPost } from './fixtures/schedule.mjs';

test('liveness endpoint responds without a database connection', async ({ request }) => {
  const response = await request.get('/api/health/live');
  expect(response.status()).toBe(200);
  await expect(response.json()).resolves.toEqual({ status: 'ok' });
});

// Only the production server answers this with 404: `next dev` streams the page behind its loading boundary,
// so the status is already 200 when the post turns out to be missing.
test('a post that does not exist answers 404', async ({ request }) => {
  test.skip(Boolean(process.env.PLAYWRIGHT_BASE_URL), 'another server may be `next dev`, which answers 200 here');
  const response = await request.get('/blogs/e2e-no-such-post');
  expect(response.status()).toBe(404);
});

test('the seeded post with markup in its headings and an env fence renders', async ({ page }) => {
  const response = await page.goto(`/blogs/${RICH_POST.slug}`);
  expect(response.status()).toBe(200);
  await expect(page.getByRole('heading', { level: 2, name: 'Heading with inline code' })).toBeVisible();
  await expect(page.locator('pre code').filter({ hasText: 'E2E_EXAMPLE_NAME=example-value' })).toBeVisible();
});

test('the seeded thread has all its comments', async ({ request }) => {
  const response = await request.get(`/api/comments/${COMMENTED_POST.slug}`);
  expect(response.status()).toBe(200);
  expect((await response.json()).map((comment) => comment.body)).toEqual(MANY_COMMENTS.map((comment) => comment.body));
});

test('a post scheduled through the API is not public before its time', async ({ request }) => {
  test.skip(Boolean(process.env.PLAYWRIGHT_BASE_URL), 'writes a post, so only against the throwaway server');
  const post = await createScheduledPost(request, { secondsFromNow: 3600 });
  expect((await request.get(`/api/blogs/${post.slug}`)).status()).toBe(404);
  expect((await request.get(`/blogs/${post.slug}`)).status()).toBe(404);
});
