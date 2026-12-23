import { connect, createServer } from 'node:net';
import { expect, test } from '@playwright/test';
import { HOST } from '../scripts/perf/lib/server.mjs';
import { ADMIN_LOGIN_VALUE, JOKES } from './fixtures/data.mjs';
import { DATABASE_URL, listen, startOwnServer } from './fixtures/server.mjs';

// The jokes page takes its jokes from a cached deck; the single-joke route reads the same cached list.
const DECK = '/api/jokes/deck/1';
const RANDOM = '/api/jokes/random';
const SEEDED = JOKES.map((joke) => joke.setup);

/** Opens /jokes with a stopped clock and records the API requests. */
async function openStopped(page) {
  const requests = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith('/api/')) requests.push(pathname);
  });
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 60_000);
  const deckAnswer = page.waitForResponse((response) => response.url().endsWith(DECK));
  await page.goto('/jokes');
  return { requests, deckAnswer };
}

test.describe('the jokes page', () => {
  test('asks for one deck during the beat and never for a single joke', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const { requests, deckAnswer } = await openStopped(page);
    const status = page.getByRole('status');

    // The page's code needs timers to start, so the clock moves in small steps until the request is there.
    let elapsed = 0;
    while (!requests.includes(DECK) && elapsed < 1500) {
      await page.clock.runFor(100);
      await page.waitForTimeout(100);
      elapsed += 100;
    }
    expect(requests).toEqual([DECK]);
    await expect(status).toBeEmpty();
    await expect(page.getByRole('button', { name: 'Tell me a joke' })).toBeVisible();
    // The answer takes real time, the card's patience runs on the stopped clock: let the deck arrive first.
    await (await deckAnswer).finished();

    await page.clock.runFor(2000);
    await expect(status).not.toBeEmpty();
    const first = await status.textContent();
    expect(SEEDED).toContain(first);

    await page.getByRole('button', { name: 'See Punchline!' }).click();
    await page.getByRole('button', { name: 'Get Another Joke!' }).click();
    await expect(status).toBeEmpty();
    await page.clock.runFor(1900);
    await expect(status).toBeEmpty();
    await page.clock.runFor(100);
    await expect(status).not.toBeEmpty();
    expect(await status.textContent()).not.toBe(first);
    expect(requests).toEqual([DECK]);
  });

  test('swaps and pops the avatar, and flips the punchline, unless motion is reduced', async ({ page }) => {
    for (const reducedMotion of ['no-preference', 'reduce']) {
      await page.emulateMedia({ reducedMotion });
      await page.goto('/jokes');
      await page.evaluate(() => localStorage.clear());
      await page.reload();
      const avatar = page.getByAltText("JC's reaction");
      const see = page.getByRole('button', { name: 'See Punchline!' });
      await expect(see).toBeVisible({ timeout: 20_000 });
      const before = await avatar.getAttribute('src');
      expect(before).toMatch(/intro\..*\.webp$/);
      await see.click();
      await expect(avatar).toHaveAttribute('src', /lol\..*\.webp$/, { timeout: 20_000 });
      const animation = (locator) => locator.evaluate((node) => getComputedStyle(node).animationName);
      const punchline = page.locator('p.italic[aria-hidden="true"]').locator('..');
      if (reducedMotion === 'reduce') {
        expect(await animation(avatar.locator('..'))).toBe('none');
        expect(await animation(punchline)).toContain('fade');
      } else {
        expect(await animation(avatar.locator('..'))).toContain('pop');
        expect(await animation(punchline)).toContain('flip');
      }
      // The new source is set before its file has arrived.
      await expect.poll(() => avatar.evaluate((image) => image.naturalWidth)).toBe(240);
    }
  });
});

test.describe('the joke routes', () => {
  test('serve the deck from the cache and refuse other versions', async ({ request }) => {
    await request.get(DECK);
    const response = await request.get(DECK);
    expect(response.headers()['x-nextjs-cache']).toBe('HIT');
    expect(response.headers()['cache-control']).toContain('s-maxage=86400');
    const deck = await response.json();
    expect(deck).toHaveLength(50);
    expect(new Set(deck.map((joke) => joke.setup)).size).toBe(50);
    expect(Object.keys(deck[0]).sort()).toEqual(['isOneLiner', 'punchline', 'setup']);
    // Twice: the first answer for another version must not be stored for the second.
    for (let i = 0; i < 2; i += 1) {
      const other = await request.get('/api/jokes/deck/2');
      expect(other.status()).toBe(404);
      expect(other.headers()['x-nextjs-cache']).toBeUndefined();
    }
  });

  test('keep the single-joke contract: short shared window, CORS and preflight', async ({ request }) => {
    const origin = 'chrome-extension://abcdefghijklmnop';
    const response = await request.get(RANDOM, { headers: { origin } });
    expect(response.status()).toBe(200);
    expect(response.headers()['cache-control']).toBe('s-maxage=10');
    expect(response.headers()['access-control-allow-origin']).toBe(origin);
    expect(response.headers().vary).toContain('Origin');
    expect(Object.keys(await response.json()).sort()).toEqual(['isOneLiner', 'punchline', 'setup']);

    const preflight = await request.fetch(RANDOM, { method: 'OPTIONS', headers: { origin } });
    expect(preflight.status()).toBe(204);
    expect(preflight.headers()['access-control-allow-methods']).toBe('GET, OPTIONS');
    expect(preflight.headers()['access-control-allow-origin']).toBe(origin);
    expect(preflight.headers().vary).toContain('Origin');
  });

  test('pick many different jokes', async ({ request }) => {
    expect((await pickJokes(request, RANDOM)).size).toBeGreaterThan(5);
  });

  // The read count of the database is shared with every other test, some of which open pages that list the jokes. So
  // this takes a server of its own and counts what that server sends to the database.
  test('pick many jokes with one read of the list', async ({ request }) => {
    test.skip(Boolean(process.env.PLAYWRIGHT_BASE_URL), 'starts its own server from the test build');
    const database = await relayDatabase();
    try {
      const server = await startOwnServer({ DATABASE_URL: database.url });
      try {
        expect((await pickJokes(request, server.origin + RANDOM)).size).toBeGreaterThan(5);
        // Not 0 either: that would mean the relay saw nothing.
        expect(database.jokeStatements()).toHaveLength(1);
      } finally {
        await server.close();
      }
    } finally {
      await database.close();
    }
  });
});

async function pickJokes(request, url) {
  const setups = new Set();
  for (let i = 0; i < 30; i += 1) setups.add((await (await request.get(url)).json()).setup);
  return setups;
}

/** Passes connections on to the test database and keeps every statement on the jokes table that is sent through. */
async function relayDatabase() {
  const target = new URL(DATABASE_URL);
  const sent = [];
  const sockets = new Set();
  const relay = createServer((client) => {
    const upstream = connect({ host: target.hostname, port: Number(target.port || 5432) });
    const index = sent.push('') - 1;
    client.on('data', (bytes) => { sent[index] += bytes.toString('latin1'); });
    client.pipe(upstream).pipe(client);
    for (const socket of [client, upstream]) {
      sockets.add(socket);
      socket.on('error', () => { client.destroy(); upstream.destroy(); });
    }
  });
  const url = new URL(DATABASE_URL);
  url.host = `${HOST}:${await listen(relay)}`;
  return {
    url: url.href,
    // A statement ends with a zero byte in the database protocol.
    jokeStatements: () => sent.flatMap((bytes) => bytes.split('\0')).filter((text) => /from "jokes"/i.test(text)),
    async close() {
      sockets.forEach((socket) => socket.destroy());
      await new Promise((resolve) => relay.close(resolve));
    },
  };
}

test('an admin sees every joke, a write purges the deck, and the top 10 is saved', async ({ page }) => {
  test.skip(Boolean(process.env.PLAYWRIGHT_BASE_URL), 'writes jokes: only against the throwaway server');
  const login = await page.request.post('/api/admin/login', { data: { password: ADMIN_LOGIN_VALUE } });
  expect(login.status()).toBe(200);

  const list = await page.request.get('/api/jokes?limit=200');
  expect(list.headers()['cache-control']).toBe('private, no-store');
  await page.goto('/admin/jokes');
  await expect(page.getByText(SEEDED.at(-1), { exact: true })).toBeVisible();

  const cacheState = async () => (await page.request.get(DECK)).headers()['x-nextjs-cache'];
  await cacheState();
  expect(await cacheState()).toBe('HIT');
  const joke = { setup: `E2E purge joke ${Date.now()}`, punchline: 'Gone soon.' };
  const created = await page.request.post('/api/jokes', {
    headers: { 'x-blog-secret': process.env.E2E_BLOG_API_SECRET },
    data: joke,
  });
  expect(created.status()).toBe(201);
  const { id } = await created.json();
  try {
    // Creating the joke purged the deck. Checked first: every write in the loop below purges as well.
    expect(await cacheState()).not.toBe('HIT');
    expect(await cacheState()).toBe('HIT');
    // Another method while nothing is stored (each write purges) must not be stored in the deck's place.
    const others = { POST: 405, PUT: 405, PATCH: 405, DELETE: 405, OPTIONS: 204, PROPFIND: 400 };
    for (const [method, status] of Object.entries(others)) {
      expect((await page.request.patch(`/api/jokes/${id}`, { data: { ...joke, punchline: `Before ${method}.` } })).status()).toBe(200);
      expect((await page.request.fetch(DECK, { method })).status(), method).toBe(status);
      const deck = await page.request.get(DECK);
      expect(deck.status(), `GET after ${method}`).toBe(200);
      expect(await deck.json()).toHaveLength(50);
      expect(await cacheState(), `second GET after ${method}`).toBe('HIT');
    }
    expect((await page.request.patch(`/api/jokes/${id}`, { data: { ...joke, punchline: 'Edited.' } })).status()).toBe(200);
    expect(await cacheState()).not.toBe('HIT');
    expect(await cacheState()).toBe('HIT');
  } finally {
    expect((await page.request.delete(`/api/jokes/${id}`)).status()).toBe(200);
  }
  expect(await cacheState()).not.toBe('HIT');

  await test.step('save the top 10 and read it back', () => saveTopTen(page.request));
});

/** Saves rankings through the admin session and reads them back from the database through the list. */
async function saveTopTen(request) {
  const list = async () => (await (await request.get('/api/jokes?limit=200')).json()).data;
  const ranking = async () => (await list())
    .filter((joke) => joke.top10_rank !== null)
    .sort((a, b) => a.top10_rank - b.top10_rank)
    .map((joke) => [joke.id, joke.top10_rank]);
  const save = (jokeIds) => request.patch('/api/jokes/top10', { data: { jokeIds } });
  const ranked = (ids) => ids.map((id, index) => [id, index + 1]);

  const before = (await ranking()).map(([id]) => id);
  const ids = (await list()).map((joke) => joke.id);
  const [a, b, c] = ids;
  try {
    const saved = await save([c, a, b]);
    expect(saved.status()).toBe(200);
    expect(await saved.json()).toEqual({ savedCount: 3, droppedCount: 0, savedIds: [c, a, b] });
    expect(await ranking()).toEqual(ranked([c, a, b]));

    // A repeated id counts once, in its first place.
    expect(await (await save([b, b, a, b])).json()).toEqual({ savedCount: 2, droppedCount: 0, savedIds: [b, a] });
    expect(await ranking()).toEqual(ranked([b, a]));

    // Up to 15 can be staged; the first ten are saved.
    const twelve = ids.slice(0, 12);
    expect(await (await save(twelve)).json()).toEqual({ savedCount: 10, droppedCount: 2, savedIds: twelve.slice(0, 10) });
    expect(await ranking()).toEqual(ranked(twelve.slice(0, 10)));

    // Refused requests leave the saved ranking alone: unknown ids, one beyond the column's range, too many.
    for (const refused of [[a, 2147483647], [a, 99999999999], ids.slice(0, 16)]) {
      expect((await save(refused)).status(), String(refused)).toBe(400);
    }
    expect(await ranking()).toEqual(ranked(twelve.slice(0, 10)));

    // Saves that overlap (two admin tabs) all succeed, and one whole list is left ranked.
    const lists = [0, 3, 6, 9].map((start) => ids.slice(start, start + 3));
    for (let round = 0; round < 5; round += 1) {
      const answers = await Promise.all(lists.map((list) => save(list)));
      expect(answers.map((answer) => answer.status()), `round ${round}`).toEqual([200, 200, 200, 200]);
      expect(lists.map(ranked)).toContainEqual(await ranking());
    }

    expect(await (await save([])).json()).toEqual({ savedCount: 0, droppedCount: 0, savedIds: [] });
    expect(await ranking()).toEqual([]);
  } finally {
    await save(before);
  }
  expect(await ranking()).toEqual(ranked(before));
}
