import { setTimeout as sleep } from 'node:timers/promises';
import { expect, test } from '@playwright/test';
import { openDatabaseStats } from '../scripts/perf/lib/db.mjs';
import { sharedMaxAge } from '../scripts/perf/lib/probes.mjs';
import { CODE_POST, COMMENT, COMMENTED_POST, RICH_POST, UNPUBLISHED_POST } from './fixtures/data.mjs';
import { createScheduledPost } from './fixtures/schedule.mjs';

const DAY = 86400;
const HOUR = 3600;
const DATABASE_URL = process.env.DATABASE_URL || 'postgresql://byjc:byjc_dev@127.0.0.1:5432/byjc';
const elsewhere = Boolean(process.env.PLAYWRIGHT_BASE_URL);
const windowOf = (response) => sharedMaxAge(response.headers()['cache-control']);

test('a published post renders its title, body text and code block', async ({ page }) => {
  const response = await page.goto(`/blogs/${CODE_POST.slug}`);
  expect(response.status()).toBe(200);

  await expect(page.getByRole('heading', { level: 1, name: CODE_POST.title })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(CODE_POST.bodyText)).toBeVisible();
  await expect(page.locator('pre code').filter({ hasText: CODE_POST.codeText })).toBeVisible();
});

// Only the production server answers 404: `next dev` streams the page behind its loading boundary, so the status is
// already 200 when the post turns out not to be public.
test('an unpublished post shows the not-found page and none of its content', async ({ page }) => {
  const response = await page.goto(`/blogs/${UNPUBLISHED_POST.slug}`);
  if (!elsewhere) expect(response.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1, name: '404' })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('heading', { level: 2, name: 'Page Not Found' })).toBeVisible();
  await expect(page.getByText(UNPUBLISHED_POST.title)).toHaveCount(0);
  await expect(page.getByText(UNPUBLISHED_POST.description)).toHaveCount(0);
});

test('a visit is one document: the comments are in it and nothing is asked of the API', async ({ page, request }) => {
  const calls = [];
  page.on('request', (sent) => { if (new URL(sent.url()).pathname.startsWith('/api/')) calls.push(sent.url()); });
  await page.goto(`/blogs/${CODE_POST.slug}`);
  await expect(page.locator('#comments').getByText(COMMENT.body)).toBeVisible();
  await page.waitForLoadState('networkidle');
  await page.locator('#comments').scrollIntoViewIfNeeded();
  await page.waitForTimeout(1000);
  expect(calls).toEqual([]);
  expect(await (await request.get(`/blogs/${CODE_POST.slug}`)).text()).toContain(COMMENT.body);
});

test('every entry of the table of contents leads to its heading', async ({ page }) => {
  await page.goto(`/blogs/${RICH_POST.slug}`);
  const links = page.locator('details a[href^="#"]');
  await expect(links).toHaveText(['A linked heading', 'Heading with inline code', 'An emphasised and strong heading']);
  for (const link of await links.all()) {
    const id = (await link.getAttribute('href')).slice(1);
    await link.click();
    expect(new URL(page.url()).hash).toBe(`#${id}`);
    await expect(page.locator(`article [id="${id}"]`)).toBeInViewport();
  }
});

test('an env block is highlighted', async ({ page }) => {
  await page.goto(`/blogs/${RICH_POST.slug}`);
  expect(await page.locator('pre[data-language="env"] span[style*="color"]').count()).toBeGreaterThan(1);
});

test('a repeat request is a stored copy and runs no SQL, whatever the method', async ({ request }, testInfo) => {
  test.setTimeout(90_000);
  test.skip(elsewhere, 'reads the statistics of the test database');
  const path = `/blogs/${CODE_POST.slug}`;
  const stats = await openDatabaseStats({ POSTGRES_URL: '', DATABASE_URL });
  if (!stats.available) testInfo.annotations.push({ type: 'sql', description: 'not counted: pg_stat_statements is not loaded' });
  try {
    // Other specs write and query meanwhile, which can add statements or drop the copy but never hide a query.
    await expect(async () => {
      expect((await request.get(path)).status()).toBe(200);
      const before = await stats.read();
      const response = await request.get(path);
      expect((await stats.read()).statements).toBe(before.statements);
      expect(response.headers()['x-nextjs-cache']).toBe('HIT');
      expect(windowOf(response)).toBeGreaterThan(HOUR);
      expect(windowOf(response)).toBeLessThanOrEqual(DAY);
    }).toPass({ timeout: 60_000 });
  } finally {
    await stats.close();
  }
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) await request.fetch(path, { method });
  const after = await request.get(path);
  expect(after.status()).toBe(200);
  expect(await after.text()).toContain(CODE_POST.bodyText);
});

test('a missing post is kept for an hour at most', async ({ request }) => {
  test.skip(elsewhere, 'another server may be `next dev`');
  for (const slug of ['e2e-no-such-post', UNPUBLISHED_POST.slug]) {
    const response = await request.get(`/blogs/${slug}`);
    expect(response.status(), slug).toBe(404);
    expect(windowOf(response), slug).toBeLessThanOrEqual(HOUR);
  }
});

test('a scheduled post is not found until it is due, then opens by itself', async ({ request }) => {
  test.setTimeout(90_000);
  test.skip(elsewhere, 'writes a post, so only against the throwaway server');
  const seconds = 30;
  const createdAt = Date.now();
  const at = (second) => sleep(Math.max(0, createdAt + second * 1000 - Date.now()));
  const post = await createScheduledPost(request, { secondsFromNow: seconds });
  const path = `/blogs/${post.slug}`;
  // The write purges again after 12 seconds; a copy stored before that says nothing about its window.
  await at(16);
  const early = await request.get(path);
  expect(early.status()).toBe(404);
  expect(await early.text()).not.toContain(post.title);
  expect(windowOf(early)).toBeLessThanOrEqual(seconds - 16 + 2);
  await at(seconds + 2);
  // The first request after the time may still get the old answer; it starts the renewal.
  await request.get(path);
  await expect.poll(async () => (await request.get(path)).status(), { timeout: 10_000 }).toBe(200);
});

// Measured with the seeded thread of 35, plus 3%. Without the limit of 30 in the page it would grow with the thread.
test('a post with a long thread stays within its size', async ({ request }) => {
  expect((await (await request.get(`/blogs/${COMMENTED_POST.slug}`)).body()).length).toBeLessThanOrEqual(105_400);
});
