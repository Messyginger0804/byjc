import { randomBytes } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { openBenchDatabase } from '../scripts/perf/lib/db.mjs';
import { adminCookie } from './fixtures/admin.mjs';
import { COMMENTED_POST, MANY_COMMENTS } from './fixtures/data.mjs';
import { createScheduledPost, waitUntilListed } from './fixtures/schedule.mjs';

// Comments are part of the stored post page. Posting is limited to five a minute for the whole suite, so this file
// posts three times and adds the other comments with SQL.
const DATABASE_URL = process.env.DATABASE_URL || 'postgresql://byjc:byjc_dev@127.0.0.1:5432/byjc';
test.skip(Boolean(process.env.PLAYWRIGHT_BASE_URL), 'writes comments, so only against the throwaway server');

const thread = (page) => page.locator('#comments');
const unique = (text) => `${text} ${randomBytes(4).toString('hex')}`;
/** Paths of the API requests the page makes from now on, with their method. */
function watchApi(page) {
  const calls = [];
  page.on('request', (sent) => {
    const { pathname } = new URL(sent.url());
    if (pathname.startsWith('/api/')) calls.push(`${sent.method()} ${pathname}`);
  });
  return calls;
}

test('a posted comment shows at once, after leaving and coming back, and for the next visitor', async ({ page, request }) => {
  test.setTimeout(60_000);
  const post = await createScheduledPost(request, { secondsFromNow: -60 });
  await waitUntilListed(request, post);
  const path = `/blogs/${post.slug}`;
  const calls = watchApi(page);
  const openFromList = async () => {
    await expect(page).toHaveURL(/\/blogs$/);
    await page.locator(`main a[href="${path}"]`).first().click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
  };
  // Through a link, not by its address: only then does the browser keep the page and show it again on the way back.
  await page.goto('/blogs');
  await openFromList();
  await expect(thread(page).getByText('Be the first to leave a comment!')).toBeVisible();
  await page.evaluate(() => { window.sameDocument = true; });

  const body = unique('Posted in the browser');
  // The page fetched again after the comment. Not `networkidle`, which may never come after an in-site visit: Chromium
  // renews a prefetch in its cache by itself (`stale-while-revalidate`) and never reports that request as finished.
  const refreshed = page.waitForResponse((response) => {
    const headers = response.request().headers();
    return new URL(response.url()).pathname === path && headers.rsc === '1' && !headers['next-router-prefetch'];
  });
  await page.getByLabel('Your name').fill('E2E Visitor');
  await page.getByLabel('Write a comment').fill(body);
  await page.getByRole('button', { name: 'Post Comment' }).click();
  await expect(thread(page).getByText(body)).toHaveCount(1);
  await expect(thread(page).getByRole('heading', { level: 2 })).toHaveText('Comments (1)');
  await (await refreshed).finished();

  // The header hides while the page is scrolled down.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator('header a[href$="/blogs"]').first().click();
  await expect(thread(page)).toHaveCount(0);
  await openFromList();
  await expect(thread(page).getByText(body)).toHaveCount(1);
  expect(await page.evaluate(() => window.sameDocument)).toBe(true);
  expect(calls).toEqual([`POST /api/comments/${post.slug}`]);

  // A repeated comment is refused and stays single.
  await page.getByLabel('Your name').fill('E2E Visitor');
  await page.getByLabel('Write a comment').fill(body);
  await page.getByRole('button', { name: 'Post Comment' }).click();
  await expect(thread(page).getByRole('alert')).toHaveText('That comment was already posted.');
  await expect(thread(page).getByRole('listitem').getByText(body)).toHaveCount(1);

  expect(await (await request.get(path)).text()).toContain(body);
});

test('a long thread is completed once in the browser, in order', async ({ page, request }) => {
  const html = await (await request.get(`/blogs/${COMMENTED_POST.slug}`)).text();
  const inPage = MANY_COMMENTS.filter(({ body }) => html.includes(`>${body}<`)).map(({ body }) => body);
  expect(inPage).toEqual(MANY_COMMENTS.slice(-30).map(({ body }) => body));

  const calls = watchApi(page);
  await page.goto(`/blogs/${COMMENTED_POST.slug}`);
  await expect(thread(page).locator('li p')).toHaveText(MANY_COMMENTS.map(({ body }) => body));
  await expect(thread(page).getByRole('heading', { level: 2 })).toHaveText(`Comments (${MANY_COMMENTS.length})`);
  await page.waitForLoadState('networkidle');
  expect(calls).toEqual([`GET /api/comments/${COMMENTED_POST.slug}`]);
});

test('a visitor in another time zone sees the same dates and no hydration error', async ({ browser }) => {
  const context = await browser.newContext({ timezoneId: 'Asia/Tokyo', locale: 'de-DE' });
  const page = await context.newPage();
  const problems = [];
  page.on('console', (message) => { if (['error', 'warning'].includes(message.type())) problems.push(message.text()); });
  page.on('pageerror', (error) => problems.push(error.message));
  await page.goto(`/blogs/${COMMENTED_POST.slug}`);
  await expect(thread(page).locator('li')).toHaveCount(MANY_COMMENTS.length);
  // The seeded comments are from just after midnight UTC on 2 January: still the first in the zone of the blog.
  await expect(thread(page).locator('li').first()).toContainText('Jan 1, 2026');
  await page.waitForTimeout(1000);
  expect(problems.filter((text) => /hydrat|Minified React error #4(18|23|25)|did not match/i.test(text))).toEqual([]);
  await context.close();
});

test('saving the post through the API also renews its comments, for a change made with SQL', async ({ request }) => {
  const post = await createScheduledPost(request, { secondsFromNow: -60 });
  const path = `/blogs/${post.slug}`;
  const database = await openBenchDatabase({ POSTGRES_URL: '', DATABASE_URL });
  const body = unique('Added with SQL');
  const html = async () => (await request.get(path)).text();
  const save = async () => expect((await request.patch(`/api/blogs/${post.slug}`, {
    headers: { 'x-blog-secret': process.env.E2E_BLOG_API_SECRET }, data: { title: post.title },
  })).status()).toBe(200);
  try {
    expect(await html()).not.toContain(body);
    await database.query('INSERT INTO comments (blog_id, name, body) SELECT id, $2, $3 FROM blogs WHERE slug = $1', [post.slug, 'E2E SQL', body]);
    await save();
    expect(await html()).toContain(body);
    await database.query('DELETE FROM comments WHERE body = $1', [body]);
    await save();
    expect(await html()).not.toContain(body);
  } finally {
    await database.end();
  }
});

test('a comment deleted by the admin is gone on the next request', async ({ page, request }) => {
  test.setTimeout(60_000);
  const post = await createScheduledPost(request, { secondsFromNow: -60 });
  await waitUntilListed(request, post);
  const path = `/blogs/${post.slug}`;
  const body = unique('To be deleted');
  const created = await request.post(`/api/comments/${post.slug}`, { data: { name: 'E2E Visitor', body } });
  expect(created.status()).toBe(201);
  await page.goto(path);
  await expect(thread(page).getByText(body)).toBeVisible();

  const { id } = await created.json();
  expect((await request.delete(`/api/admin/comments/${id}`)).status()).toBe(401);
  await page.reload();
  await expect(thread(page).getByText(body)).toBeVisible();

  const deleted = await request.delete(`/api/admin/comments/${id}`, { headers: { cookie: await adminCookie() } });
  expect(deleted.status()).toBe(200);
  await page.reload();
  await expect(thread(page).getByText('Be the first to leave a comment!')).toBeVisible();
  expect(await (await request.get(path)).text()).not.toContain(body);
});
