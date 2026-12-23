import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { startOwnServer } from './fixtures/server.mjs';

// The test build has no database, so its home page is prerendered without posts. A click on a Home link only ever
// sends prefetch requests, and those are answered from that copy without renewing it. The Docker image therefore asks
// for the document itself when it starts. This needs a server that nothing has asked for `/` yet, so it has its own.
test.skip(Boolean(process.env.PLAYWRIGHT_BASE_URL), 'starts its own server from the test build');

test('a prefetch of the home page shows the posts although nobody has opened it', async () => {
  test.setTimeout(90_000);
  // As the Dockerfile sets it.
  const server = await startOwnServer({ WARM_HOME_PAGE: '1' });
  try {
    const prefetch = async () => (await fetch(`${server.origin}/`, {
      headers: { rsc: '1', 'next-router-prefetch': '1', 'next-router-segment-prefetch': '/__PAGE__' },
    })).text();
    await expect.poll(prefetch, { timeout: 20_000 }).toContain('/blogs/e2e-');
  } finally {
    await server.close();
  }
});

// Inside Vercel a segment prefetch of a post has its own path, which the proxy lets through by its shape. The shape is
// Next.js's, so the paths are read from what the server stored: an upgrade that changes it fails here.
test('the proxy lets the segments of a post through, as on Vercel, and nothing else below a post', async ({ request }) => {
  test.setTimeout(90_000);
  const { app, origin, close } = await startOwnServer({ VERCEL: '1' });
  try {
    const [, slug] = (await (await request.get(`${origin}/blogs`)).text()).match(/href="\/blogs\/(e2e-[a-z0-9-]+)"/);
    expect((await request.get(`${origin}/blogs/${slug}`)).status()).toBe(200);

    let names = [];
    await expect.poll(async () => {
      const stored = await readdir(path.join(app, '.next/server'), { recursive: true });
      names = stored
        .map((file) => file.split(`blogs/${slug}.segments/`)[1])
        .filter((name) => name?.endsWith('.segment.rsc'));
      return names.length;
    }).toBeGreaterThan(0);

    const cacheControl = async (name) =>
      (await request.get(`${origin}/blogs/${slug}.segments/${name}`)).headers()['cache-control'];
    for (const name of names) expect(await cacheControl(name), name).not.toBe('no-store');
    for (const below of ['x', '.rsc', 'x.segments/_tree.segment.rsc']) {
      expect((await request.get(`${origin}/blogs/${slug}/${below}`)).headers()['cache-control'], below).toBe('no-store');
    }
  } finally {
    await close();
  }
});
