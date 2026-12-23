import { once } from 'node:events';
import { readdir } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { HOST } from '../scripts/perf/lib/server.mjs';
import { CODE_POST } from './fixtures/data.mjs';
import { startOwnServer } from './fixtures/server.mjs';

// /blogs is an optional catch-all: a deeper path that reached it would be stored as its own 404, without limit. The
// proxy refuses those paths, but Next.js shows it a changed path (a final `.rsc` is cut off), while the router uses the
// one that was sent. So the paths are sent as written here, and the proof is what the server has on disk afterwards.
test.skip(Boolean(process.env.PLAYWRIGHT_BASE_URL), 'starts its own server from the test build');

/** Sends `target` as it is: no URL parsing, no redirects. */
async function send(port, target, { method = 'GET', headers = {} } = {}) {
  const request = http.request({ host: HOST, port, path: target, method, headers: { host: `localhost:${port}`, ...headers } });
  request.end();
  const [response] = await once(request, 'response');
  response.resume();
  await once(response, 'end');
  return { status: response.statusCode, headers: response.headers };
}

const PREFETCH = { rsc: '1', 'next-router-prefetch': '1', 'next-router-segment-prefetch': '/_tree' };

for (const vercel of ['', '1']) {
  // With VERCEL set, paths of the form of a segment prefetch pass (see SEGMENT_PREFETCH in src/proxy.js) and are left out.
  test(`no form of a path below a post is stored${vercel && ', nor with VERCEL set, except segment prefetches'}`, async () => {
    test.setTimeout(90_000);
    const { app, port, origin, close } = await startOwnServer(vercel ? { VERCEL: vercel } : {});
    try {
      const buildId = (await readdir(path.join(app, '.next/static'))).find((name) => !['chunks', 'media', 'css'].includes(name));
      const stored = async (prefix) => (await readdir(path.join(app, '.next/server'), { recursive: true }))
        .filter((file) => file.includes(`blogs/${prefix}`));

      const below = [
        '/x', '/x.png', '/x/y/z', '/x.rsc', '/.rsc', '/.rsc?a=1', '/.rsc.rsc', '/..rsc', '/...rsc', '/%2e%2E.rsc', '/x/.rsc', '/x/...rsc',
        '/%2Fx', '/%5Cx', '/%00', '/%0A', '/%23x', '/%3Fx', '/;x', '.segments/.rsc', '%2Fb/.rsc', '%E0%A4%A/x', '%E0%A4%A/.rsc',
        '.segments/x', '.segments/a/b/c', '.segments/x/.rsc', '.segments/_tree.segment/x', '.segments/x.segment/.rsc', '.segments/x.segment/a/...rsc',
        ...(vercel ? [] : ['.segments/_tree.segment.rsc', '.segments/x.segment.rsc', '.segments/x.segment', '.segments/x/y.segment']),
      ].map((tail) => `/blogs/junk${tail}`);
      below.push(`/_next/data/${buildId}/blogs/junk/x.json`, `/_next/data/${buildId}/blogs/junk/.rsc.json`, `/_next/data/${buildId}/blogs/junk/...json`);
      for (const target of below) {
        for (const options of [{}, { method: 'HEAD' }, { method: 'POST' }, { headers: { rsc: '1' } }, { headers: PREFETCH }]) {
          const { status, headers } = await send(port, target, options);
          expect(status, `${options.method ?? 'GET'} ${target}`).toBe(404);
          expect(headers['cache-control'], target).toBe('no-store');
        }
      }
      // These are redirected to the plain spelling, so the router never matches them.
      for (const target of ['/blogs/junk/', '/blogs/junk//x', '/blogs/junk\\x', '/blogs/junk/.', '/blogs/junk/x/..', '//blogs/junk/x']) {
        expect((await send(port, target)).status, target).toBe(308);
      }

      // What belongs under /blogs still answers, and is stored: so the count above would see an entry.
      for (const target of ['/blogs', `/blogs/${CODE_POST.slug}`, `/blogs/${CODE_POST.slug}?x=/a/b`]) {
        expect((await send(port, target)).status, target).toBe(200);
      }
      for (const tail of ['', `/${CODE_POST.slug}`]) {
        const answer = await fetch(`${origin}/blogs${tail}`, { headers: PREFETCH });
        expect(answer.status, `prefetch of /blogs${tail}`).toBe(200);
        expect(answer.headers.get('content-type')).toContain('text/x-component');
      }
      await expect.poll(async () => (await stored(CODE_POST.slug)).length).toBeGreaterThan(0);
      expect(await stored('junk')).toEqual([]);
    } finally {
      await close();
    }
  });
}
