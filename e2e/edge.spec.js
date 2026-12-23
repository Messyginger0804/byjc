// What the matcher in src/proxy.js and the rules in next.config.js do on the built server.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, test } from '@playwright/test';
import { ADMIN_LOGIN_VALUE } from './fixtures/data.mjs';

const { getMiddlewareRouteMatcher } = createRequire(import.meta.url)('next/dist/shared/lib/router/utils/middleware-route-matcher.js');

test.skip(Boolean(process.env.PLAYWRIGHT_BASE_URL), 'needs this checkout\'s build, its test login and a server that takes any Host header');

const get = (request, host, path) => request.get(path, { headers: { host }, maxRedirects: 0 });

test('the built proxy leaves public pages alone and runs on /admin and the subdomains', () => {
  const manifest = JSON.parse(readFileSync(new URL('../.next/server/functions-config-manifest.json', import.meta.url), 'utf8'));
  const matches = getMiddlewareRouteMatcher(manifest.functions['/_middleware'].matchers);
  const runs = (host, path) => matches(path, { headers: { host } }, {});
  for (const host of ['www.byjc.dev', 'byjc.dev', 'a-preview.vercel.app']) {
    for (const path of ['/', '/index', '/blogs', '/blogs/a-post', '/about', '/nope']) expect(runs(host, path), `${host}${path}`).toBe(false);
    for (const path of ['/admin', '/admin/jokes', '/admin/login', '/admin/jokes.rsc']) expect(runs(host, path), `${host}${path}`).toBe(true);
  }
  for (const path of ['/', '/index.rsc', '/blogs', '/admin']) expect(runs('github.byjc.dev', path), path).toBe(true);
});

test('admin pages ask for a login on every host', async ({ request }) => {
  for (const host of ['www.byjc.dev', 'github.byjc.dev', 'about.byjc.dev', 'localhost:3000']) {
    for (const path of ['/admin', '/admin/jokes', '/admin/comments', '/admin/jokes.rsc', '/administrator']) {
      const response = await get(request, host, path);
      expect(response.status(), `${host}${path}`).toBe(307);
      expect(response.headers().location, `${host}${path}`).toMatch(/^(http:\/\/[^/]+)?\/admin\/login$/);
    }
  }
});

test('the subdomains lead to their pages in one step', async ({ request }) => {
  const steps = [
    ['github.byjc.dev', '/', 308, 'https://github.com/Messyginger0804'],
    ['resume.byjc.dev', '/', 307, 'https://www.byjc.dev/resume'],
    ['resume.byjc.dev', '/a/b?c=1', 307, 'https://www.byjc.dev/resume/a/b?c=1'],
    ['blogs.byjc.dev', '/a?b=1', 308, 'https://www.byjc.dev/a?b=1'],
  ];
  for (const [host, path, status, location] of steps) {
    const response = await get(request, host, path);
    expect(response.status(), `${host}${path}`).toBe(status);
    expect(response.headers().location, `${host}${path}`).toBe(location);
  }
  const about = await get(request, 'about.byjc.dev', '/');
  expect(about.status()).toBe(200);
  expect(await about.text()).toContain('<title>About Me');
});

test('the resume downloads as a PDF that search engines leave out', async ({ request }) => {
  const download = await request.get('/api/resume/download');
  expect(download.status()).toBe(200);
  expect(download.headers()).toMatchObject({
    'content-type': 'application/pdf',
    'content-disposition': 'attachment; filename="resume.pdf"',
    'cache-control': 'public, max-age=3600',
    'x-robots-tag': 'noindex, nofollow',
    'x-content-type-options': 'nosniff',
  });
  const body = await download.body();
  expect(body.subarray(0, 5).toString()).toBe('%PDF-');

  const file = await request.get('/assets/resume.pdf');
  expect(file.headers()).toMatchObject({ 'x-robots-tag': 'noindex, nofollow', 'cache-control': 'public, max-age=3600' });
  expect(body.equals(await file.body())).toBe(true);
});

test('the resume download refuses other methods and ignores a range beyond its end', async ({ request }) => {
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
    expect((await request.fetch('/api/resume/download', { method })).status(), method).toBe(405);
  }
  expect((await request.get('/api/resume/download', { headers: { range: 'bytes=99999999-' } })).status()).toBe(200);
});

test('public images are kept for a day and a missing one is not', async ({ request }) => {
  const image = await request.get('/assets/home/jc-cutout.webp');
  expect(image.status()).toBe(200);
  expect(image.headers()['cache-control']).toBe('public, max-age=86400, stale-while-revalidate=604800');
  const missing = await request.get('/blog-images/no-such-image.png');
  expect(missing.status()).toBe(404);
  expect(missing.headers()['cache-control']).toContain('no-store');
});

test('images are offered and made up to 1920 px, for one quality', async ({ request }) => {
  const html = await (await request.get('/portfolio')).text();
  expect(html).toContain('w=1920');
  expect(html).not.toMatch(/w=(2048|3840)\b/);
  const variant = (query) => request.get(`/_next/image?url=${encodeURIComponent('/assets/home/jc-cutout.webp')}&${query}`);
  const made = await variant('w=640&q=75');
  expect(made.status()).toBe(200);
  expect(made.headers()['cache-control']).toBe('public, max-age=86400, must-revalidate');
  expect((await variant('w=3840&q=75')).status()).toBe(400);
  expect((await variant('w=640&q=80')).status()).toBe(400);
});

test('a signed-in admin moves between admin pages without a new document', async ({ page }) => {
  await page.goto('/admin/login');
  await page.waitForLoadState('networkidle');
  await page.getByPlaceholder('••••••••').fill(ADMIN_LOGIN_VALUE);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/admin\/jokes$/);

  // From before the page opens: the link's prefetch may have brought the data by the time of the click.
  const data = page.waitForResponse((r) => new URL(r.url()).pathname === '/admin/jokes' && r.url().includes('_rsc='));
  await page.goto('/admin/comments');
  await expect(page.locator('h1')).toHaveText('Comments');
  await page.evaluate(() => { window.sameDocument = true; });
  await page.locator('a[href="/admin/jokes"]').click();
  expect((await data).status()).toBe(200);
  await expect(page).toHaveURL(/\/admin\/jokes$/);
  expect(await page.evaluate(() => window.sameDocument)).toBe(true);
});

test('the feed and the sitemap still answer GET and HEAD on every host', async ({ request }) => {
  for (const host of ['www.byjc.dev', 'byjc.dev', 'github.byjc.dev', 'about.byjc.dev']) {
    for (const [path, start] of [['/feed.xml', '<rss'], ['/sitemap.xml', '<urlset']]) {
      const got = await get(request, host, path);
      expect(got.status(), `${host}${path}`).toBe(200);
      expect(got.headers()['content-type'], `${host}${path}`).toContain('application/xml');
      expect(await got.text(), `${host}${path}`).toContain(start);
      expect((await request.head(path, { headers: { host } })).status(), `${host}${path}`).toBe(200);
    }
  }
});

// A stored route would keep the answer to any of these under its own path (see edge-and-deploy.md).
test('the proxy answers other methods on the stored routes itself', async ({ request }) => {
  const answers = { OPTIONS: 204, POST: 405, PUT: 405, PATCH: 405, DELETE: 405, PROPFIND: 400 };
  for (const path of ['/feed.xml', '/sitemap.xml', '/api/jokes/deck/1']) {
    for (const [method, status] of Object.entries(answers)) {
      const response = await request.fetch(path, { method });
      expect(response.status(), `${method} ${path}`).toBe(status);
      expect(response.headers().allow, `${method} ${path}`).toBe(method === 'OPTIONS' ? 'GET, HEAD, OPTIONS' : undefined);
      // Next adds this header to what an app route answers, not to what the proxy answers.
      expect(response.headers().vary ?? '', `${method} ${path}`).not.toContain('next-router');
    }
  }
});

test('nothing else under the stored routes reaches a route', async ({ request }) => {
  for (const path of ['/feed.xml/x', '/feed.xml/index', '/sitemap.xml/index', '/sitemap.xml/a/b', '/api/jokes/deck/2', '/api/jokes/deck/1/x']) {
    for (const method of ['GET', 'POST']) {
      const response = await request.fetch(path, { method, headers: { host: 'github.byjc.dev' }, maxRedirects: 0 });
      expect(response.status(), `${method} ${path}`).toBe(404);
      expect(await response.text(), `${method} ${path}`).toBe(path.startsWith('/api/') ? '{"error":"Not found"}' : 'Not found');
    }
  }
});
