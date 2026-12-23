import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { expect, test as base } from '@playwright/test';
import { openDatabaseStats } from '../scripts/perf/lib/db.mjs';
import { sharedMaxAge } from '../scripts/perf/lib/probes.mjs';
import { HOST } from '../scripts/perf/lib/server.mjs';
import { CODE_POST, PUBLISHED_POSTS, UNPUBLISHED_POST } from './fixtures/data.mjs';
import { createScheduledPost, waitUntilListed } from './fixtures/schedule.mjs';
import { listen, startOwnServer } from './fixtures/server.mjs';

// The lists that show published posts are stored copies: no render and no SQL between writes, fresh right after a
// write, and never kept past the publish time of a scheduled post. Everything here is read from the production
// server, because `next dev` stores no pages.
const ROUTES = ['/', '/blogs', '/categories/all', '/feed.xml', '/sitemap.xml'];
const DAY = 86400;
// The reads of the post list that one first visit of each of ROUTES makes on a cold server.
const LIST_READS = 5;
const DATABASE_URL = process.env.DATABASE_URL || 'postgresql://byjc:byjc_dev@127.0.0.1:5432/byjc';
// Read from the source, which cannot be imported here: it imports Next.js.
const SECOND_PURGE_DELAY_MS = Number(
  readFileSync(new URL('../src/lib/revalidateBlogs.js', import.meta.url), 'utf8')
    .match(/SECOND_PURGE_DELAY_MS = ([\d_]+);/)[1].replaceAll('_', ''),
);

// What a test starts for itself is ended here. Playwright also runs this after a timeout, when the rest of the test,
// a `finally` included, is never reached.
const test = base.extend({
  own: async ({ playwright }, provide) => {
    const servers = [];
    const contexts = [];
    const relays = [];
    await provide({
      /** A server nobody else uses (e2e/fixtures/server.mjs), as a request context. */
      async server(env) {
        const starting = startOwnServer(env);
        servers.push(starting);
        const { origin } = await starting;
        const context = await playwright.request.newContext({ baseURL: origin });
        contexts.push(context);
        return context;
      },
      async database() {
        const relay = await holdingDatabase();
        relays.push(relay);
        return relay;
      },
    });
    // Held answers first, so that a server can finish its requests and stop.
    relays.forEach((relay) => relay.release());
    await Promise.all(contexts.map((context) => context.dispose()));
    // A server that is still starting is waited for; one that failed to start has cleaned up itself.
    const closed = await Promise.allSettled(servers.map(async (starting) => (await starting.catch(() => null))?.close()));
    await Promise.all(relays.map((relay) => relay.close()));
    expect(closed.filter(({ status }) => status === 'rejected')).toEqual([]);
  },
});

test.describe.configure({ timeout: 90_000 });
test.skip(Boolean(process.env.PLAYWRIGHT_BASE_URL), 'writes posts, so only against the throwaway server');

let stats;
let post;

test.beforeAll(async ({ request }) => {
  stats = await openDatabaseStats({ POSTGRES_URL: '', DATABASE_URL });
  // Already due, so it heads every list.
  post = await createScheduledPost(request, { secondsFromNow: -60 });
  await waitUntilListed(request, post, ROUTES);
});
test.afterAll(() => stats?.close());

const patch = async (request, slug, data) => {
  const response = await request.patch(`/api/blogs/${slug}`, { headers: { 'x-blog-secret': process.env.E2E_BLOG_API_SECRET }, data });
  expect(response.status()).toBe(200);
  return response.json();
};

for (const route of ROUTES) {
  test(`${route}: a repeat request is a stored copy and runs no SQL`, async ({ request }, testInfo) => {
    if (!stats.available) testInfo.annotations.push({ type: 'sql', description: 'not counted: pg_stat_statements is not loaded' });
    // Other specs write posts and query the same database meanwhile. That can only add statements or drop the
    // copy, never hide a query of this route, so one quiet pair of requests is proof.
    await expect(async () => {
      expect((await request.get(route)).status()).toBe(200);
      const before = await stats.read();
      const response = await request.get(route);
      const after = await stats.read();
      expect(response.headers()['x-nextjs-cache']).toBe('HIT');
      expect(after.statements).toBe(before.statements);
      const window = sharedMaxAge(response.headers()['cache-control']);
      expect(window).toBeGreaterThanOrEqual(1);
      expect(window).toBeLessThanOrEqual(DAY);
    }).toPass({ timeout: 60_000 });
  });
}

const newTitle = () => `E2E Edited Post ${randomBytes(6).toString('hex')}`;
// The sitemap has no titles; an edit shows there in the post's modification time.
const editShownAs = (route, updated) => (route === '/sitemap.xml' ? new Date(updated.updated_at).toISOString() : updated.title);
// Without a trusted proxy setting, POST /api/blogs answers 503 in production.
const writeEnv = () => ({ BLOG_API_SECRET: process.env.E2E_BLOG_API_SECRET, TRUSTED_PROXY_PLATFORM: 'none' });
const bodiesOf = (request) => Promise.all(ROUTES.map(async (route) => (await request.get(route)).text()));
// Past this time the second purge may have replaced what the first one left, and the answers prove nothing about it.
const expectBeforeSecondPurge = (writeSent) =>
  expect(Date.now() - writeSent, 'read too late to tell the first purge from the second').toBeLessThan(SECOND_PURGE_DELAY_MS);

// A HIT is a stored copy with no render of that page in flight: while one is, every visit gets that render's answer.
async function waitUntilStored(request) {
  for (const route of ROUTES) {
    await expect.poll(async () => (await request.get(route)).headers()['x-nextjs-cache'], { message: route }).toBe('HIT');
  }
}

// "The very next request" holds only while nobody else loads the pages, and other specs do that all the time. So
// this takes a server of its own.
test('a new post and an edit show on the very next request of every list', async ({ own }) => {
  const server = await own.server(writeEnv());
  await waitUntilStored(server);
  // Barely due, so it is among the few posts of the home page whatever other specs create.
  const createSent = Date.now();
  const created = await createScheduledPost(server, { secondsFromNow: -1 });
  const afterCreate = await bodiesOf(server);
  expectBeforeSecondPurge(createSent);
  ROUTES.forEach((route, index) => expect(afterCreate[index], route).toContain(`/blogs/${created.slug}`));

  // The create purges once more. That has to be over before the edit: it would replace the copies that a broken
  // purge of the edit had left.
  await sleep(SECOND_PURGE_DELAY_MS + 1000);
  await waitUntilStored(server);
  const editSent = Date.now();
  const updated = await patch(server, created.slug, { title: newTitle() });
  const afterEdit = await bodiesOf(server);
  expectBeforeSecondPurge(editSent);
  ROUTES.forEach((route, index) => expect(afterEdit[index], route).toContain(editShownAs(route, updated)));
});

// The claim below is about the second purge only, so no old copy may expire by itself before the claim's deadline and
// this long after it. A copy's window ends at the next scheduled post, and other specs schedule posts within seconds.
// An expired copy is now rendered again from the stored rows, which are old too; the claim must not rest on that.
const WINDOW_MARGIN_MS = 5000;
// How long the setup may take to get such copies: room for two waits for a scheduled post, and for the claim after
// them within the test's own limit.
const SETUP_LIMIT_MS = 45_000;

/**
 * Has every list of a new server store a copy from a render that read the posts before an edit and was stored after
 * the edit's purge. `short` names the lists whose copy does not stay fresh long enough for the claim.
 */
async function storeOldCopies(request, own) {
  const edited = await createScheduledPost(request, { secondsFromNow: -1 });
  const database = await own.database();
  const server = await own.server({ ...writeEnv(), DATABASE_URL: database.url });
  database.holdListReads();
  // One visit of every list, not awaited: each starts a render that reads the posts and then waits.
  const visits = Promise.all(ROUTES.map((route) => server.get(route)));
  // Awaited below; until then a failure must not count as unhandled.
  visits.catch(() => {});
  // `/` has a copy from the build and answers from it at once; the render that waits is its renewal. That copy counts
  // as fresh for its first second, and a visit in that second starts none, so `/` is visited until one does.
  await expect.poll(async () => {
    await server.get('/');
    return database.heldReads();
  }, { message: 'list reads held' }).toBe(LIST_READS);
  database.stopHolding();

  const updated = await patch(server, edited.slug, { title: newTitle() });
  const deadline = Date.now() + SECOND_PURGE_DELAY_MS + 3000;
  // No copy is stored before this, so each stays fresh for at least its window from here.
  const releasedAt = Date.now();
  database.release();
  await visits;

  // Proof that the case is set up: for every list, the render from before the edit is now the stored copy.
  const short = [];
  await Promise.all(ROUTES.map((route) => expect.poll(async () => {
    const response = await server.get(route);
    const body = await response.text();
    const stored = response.headers()['x-nextjs-cache'];
    const window = sharedMaxAge(response.headers()['cache-control']);
    const old = body.includes(edited.slug) && !body.includes(editShownAs(route, updated));
    // Also when that window is over already and the answer is STALE.
    if (old && window !== null && releasedAt + window * 1000 < deadline + WINDOW_MARGIN_MS) {
      short.push({ route, window });
      return 'short window';
    }
    return old && stored === 'HIT' ? 'old copy' : `${stored}, ${old ? 'old' : 'not the old copy'}`;
  }, { message: `${route}: the old copy is stored` }).toMatch(/^(old copy|short window)$/)));
  return { server, updated, deadline, releasedAt, short };
}

// The other half of the contract. A render that read the posts before a write and is stored after its purge counts
// as fresh, so only the second purge replaces it. The database's answers are held back to force that order.
test('an edit made while a list is rendering shows everywhere by the second purge', async ({ request, own }) => {
  const limit = Date.now() + SETUP_LIMIT_MS;
  let setup = await storeOldCopies(request, own);
  while (setup.short.length) {
    // The scheduled moment that cut the windows short is over by then; then the copies are taken again.
    const over = setup.releasedAt + Math.max(...setup.short.map(({ window }) => window)) * 1000;
    if (over > limit) {
      const named = setup.short.map(({ route, window }) => `${route} s-maxage=${window}`).join(', ');
      throw new Error(`No old copies that outlive the deadline within ${SETUP_LIMIT_MS / 1000} s, short window: ${named}`);
    }
    await sleep(Math.max(0, over - Date.now()));
    setup = await storeOldCopies(request, own);
  }
  const { server, updated, deadline } = setup;

  // Soft, so that every list that keeps the old copy is named.
  const soft = expect.configure({ soft: true });
  await Promise.all(ROUTES.map((route) => soft.poll(
    async () => (await server.get(route)).text(),
    { message: route, timeout: Math.max(1, deadline - Date.now()) },
  ).toContain(editShownAs(route, updated))));
  // It stays: looked at again once the whole time is over.
  await sleep(Math.max(0, deadline - Date.now()));
  const later = await bodiesOf(server);
  ROUTES.forEach((route, index) => soft(later[index], route).toContain(editShownAs(route, updated)));
});

test('no list shows a draft', async ({ request }) => {
  for (const route of ROUTES) expect(await (await request.get(route)).text(), route).not.toContain(UNPUBLISHED_POST.slug);
});

test('the complete lists run from the newest post to the oldest', async ({ request }) => {
  // The seed dates PUBLISHED_POSTS a day apart, newest first.
  const slugs = [post.slug, ...PUBLISHED_POSTS.map(({ slug }) => slug)];
  expect(slugs[1]).toBe(CODE_POST.slug);
  for (const route of ['/categories/all', '/feed.xml', '/sitemap.xml']) {
    const body = await (await request.get(route)).text();
    const places = slugs.map((slug) => body.indexOf(`/blogs/${slug}`));
    expect(Math.min(...places), route).toBeGreaterThanOrEqual(0);
    expect(places, route).toEqual([...places].sort((a, b) => a - b));
  }
});

test('a scheduled post appears by itself once it is due', async ({ request }) => {
  const seconds = 30;
  const createdAt = Date.now();
  const at = (second) => sleep(Math.max(0, createdAt + second * 1000 - Date.now()));
  const scheduled = await createScheduledPost(request, { secondsFromNow: seconds });
  // A write purges again 12 seconds later (SECOND_PURGE_DELAY_MS). Copies stored before that say nothing about
  // the window: the purge would drop them, and the post would appear even if copies were never renewed.
  await at(16);
  for (const route of ROUTES) {
    const response = await request.get(route);
    expect(await response.text(), route).not.toContain(scheduled.slug);
    // Whole seconds, plus one so that the renewal cannot land just before the publish time.
    expect(sharedMaxAge(response.headers()['cache-control']), route).toBeLessThanOrEqual(seconds + 1);
  }
  await at(seconds + 2);
  // The first request after the time may still get the old copy; it starts the renewal.
  for (const route of ROUTES) await request.get(route);
  for (const route of ROUTES) {
    await expect.poll(async () => (await request.get(route)).text(), { message: route, timeout: 10_000 }).toContain(scheduled.slug);
  }
});

test('a category without posts answers 404 until a post uses it', async ({ request }) => {
  const tag = `e2e-tag-${randomBytes(6).toString('hex')}`;
  const missing = await request.get(`/categories/${tag}`);
  expect(missing.status()).toBe(404);
  expect(sharedMaxAge(missing.headers()['cache-control'])).toBeLessThanOrEqual(3600);

  await createScheduledPost(request, { secondsFromNow: -120, tags: [tag] });
  expect((await request.get(`/categories/${tag}`)).status()).toBe(200);
});

test('paths below a list answer 404', async ({ request }) => {
  for (const path of ['/blogs/a/b', '/feed.xml/x', '/feed.xml/x/y', '/sitemap.xml/x', '/categories/all/x']) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
});

// /blogs is an optional catch-all: a deeper path that reached it would be stored as its own 404, without limit.
test('a path below a post is not stored', async ({ request }) => {
  for (const path of [`/blogs/a/${randomBytes(6).toString('hex')}`, `/blogs/a/${randomBytes(6).toString('hex')}.png`]) {
    for (let asked = 1; asked <= 2; asked++) {
      const response = await request.get(path);
      expect(response.status(), path).toBe(404);
      expect(response.headers()['cache-control'], path).toBe('no-store');
      expect(response.headers()['x-nextjs-cache'], path).toBeUndefined();
    }
  }
});

// Next.js stores what a stored route answers while it holds no copy, also the 405 (204) to another method, and GET
// would receive that. The proxy answers those methods before they reach the route. `/index` shares the stored copy of
// the route, and no write removes what is stored through it. PROPFIND stands for the methods the proxy does not name.
test('another method cannot be stored in place of the feed or the sitemap', async ({ request }) => {
  for (const below of ['', '/index']) {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'PROPFIND']) {
      // A write that changes nothing drops the stored copies, so the method arrives first.
      await patch(request, post.slug, { description: post.description });
      for (const path of ['/feed.xml', '/sitemap.xml']) {
        const other = await request.fetch(`${path}${below}`, { method });
        const status = below ? 404 : { OPTIONS: 204, PROPFIND: 400 }[method] ?? 405;
        expect(other.status(), `${method} ${path}${below}`).toBe(status);
        expect(other.headers()['x-nextjs-cache'], `${method} ${path}${below}`).toBeUndefined();
        const response = await request.get(path);
        expect(response.status(), `GET ${path} after ${method} ${path}${below}`).toBe(200);
        expect(response.headers()['content-type'], `GET ${path} after ${method} ${path}${below}`).toBe('application/xml');
      }
    }
  }
  for (const path of ['/feed.xml', '/sitemap.xml']) {
    expect((await request.head(path)).status(), `HEAD ${path}`).toBe(200);
    // A malformed percent-encoding would be a 500 from the route.
    expect((await request.get(`${path}/%E0%A4%A`)).status(), `GET ${path}/%E0%A4%A`).toBe(404);
  }
});

// Measured with the seeded posts, plus 3%. /blogs shows a fixed number of cards; a category lists every post.
test('the list pages stay within their size', async ({ request }) => {
  const { meta } = await (await request.get('/api/blogs')).json();
  const size = async (path) => (await (await request.get(path)).body()).length;
  expect(await size('/blogs')).toBeLessThanOrEqual(99_600);
  expect(await size('/categories/all')).toBeLessThanOrEqual(1.03 * (74_800 + 3_900 * meta.total));
});

test('the feed and the sitemap are XML documents', async ({ request }) => {
  for (const [path, root] of [['/feed.xml', '<rss '], ['/sitemap.xml', '<urlset ']]) {
    const response = await request.get(path);
    expect(response.headers()['content-type']).toBe('application/xml');
    const body = await response.text();
    expect(body.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n')).toBe(true);
    expect(body).toContain(root);
  }
});

/**
 * Passes connections on to the test database. Between `holdListReads` and `stopHolding`, the answers to reads of the
 * published posts wait for `release`; `heldReads` counts those the database has given.
 */
async function holdingDatabase() {
  const target = new URL(DATABASE_URL);
  const sockets = new Set();
  let armed = false;
  let heldReads = 0;
  let release;
  const released = new Promise((resolve) => { release = resolve; });
  const relay = createServer((client) => {
    const upstream = connect({ host: target.hostname, port: Number(target.port || 5432) });
    let holding = false;
    let answered = false;
    let sent = Promise.resolve();
    client.on('data', (bytes) => {
      const text = bytes.toString('latin1');
      if (armed && /from "blogs"[^\0]*"is_published"[^\0]*order by/.test(text)) {
        holding = true;
        answered = false;
      }
      upstream.write(bytes);
    });
    upstream.on('data', (bytes) => {
      if (holding && !answered) {
        answered = true;
        heldReads += 1;
      }
      sent = sent.then(() => holding && released).then(() => { client.write(bytes); });
    });
    for (const socket of [client, upstream]) {
      sockets.add(socket);
      socket.on('error', () => {});
      socket.on('close', () => { client.destroy(); upstream.destroy(); });
    }
  });
  const url = new URL(DATABASE_URL);
  url.host = `${HOST}:${await listen(relay)}`;
  return {
    url: url.href,
    release,
    heldReads: () => heldReads,
    holdListReads: () => { armed = true; },
    stopHolding: () => { armed = false; },
    async close() {
      sockets.forEach((socket) => socket.destroy());
      await new Promise((resolve) => relay.close(resolve));
    },
  };
}
