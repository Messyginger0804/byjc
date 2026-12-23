// The script's only real target is the live site, so here it runs against a fake server on 127.0.0.1.
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { keepalive, main, SITE_ORIGIN, table, warm } from './after-deploy.mjs';

// What Vercel sends to a client for a page it caches: it keeps s-maxage to itself.
const PAGE = 'public, max-age=0, must-revalidate';
const NO_STORE = 'private, no-cache, no-store, max-age=0, must-revalidate';

let server;
let origin;
let requests;
let routes;

const ok = (body = 'ok', extra = {}) => ({ status: 200, body, cache: ['MISS', 'HIT'], cacheControl: PAGE, ...extra });
const moved = (location) => ({ status: 308, location, cache: ['MISS', 'HIT'], cacheControl: PAGE });

function site() {
  const sitemap = (paths) => `<urlset>${paths.map((p) => `<url><loc>${origin}${p}</loc></url>`).join('')}</urlset>`;
  return {
    '/sitemap.xml': ok(sitemap(['', '/about', '/blogs', '/blogs/first-post'])),
    '/feed.xml': ok('<rss/>'),
    '/categories/all': ok('<a href="/categories/all">all</a><a class="x" href="/categories/react">react</a>'),
    '/': ok(),
    '/about': ok('ok', { cache: ['HIT', 'HIT'] }),
    '/blogs': ok('ok', { cache: ['PRERENDER', 'PRERENDER'] }),
    '/blogs/first-post': ok('ok', { cache: ['STALE', 'STALE'] }),
    '/categories/react': ok(),
    '/api/jokes/deck/1': ok('[]'),
  };
}

beforeEach(async () => {
  requests = [];
  server = createServer((req, res) => {
    const seen = requests.filter((r) => r.url === req.url).length;
    requests.push({ method: req.method, url: req.url, headers: req.headers });
    const route = routes[req.url];
    if (!route) return res.writeHead(404).end();
    const nth = (value) => (Array.isArray(value) ? value[Math.min(seen, value.length - 1)] : value);
    const headers = { 'cache-control': nth(route.cacheControl) };
    if (route.cache) headers['x-vercel-cache'] = nth(route.cache);
    if (route.location) headers.location = route.location;
    if (route.hang) return undefined;
    res.writeHead(nth(route.status), headers);
    return res.end(route.body);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  routes = site();
});

afterEach(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

let pauses;
beforeEach(() => { pauses = []; });

const run = (options = {}) => warm({ origin, pause: async (ms) => { pauses.push(ms); }, ...options });
const requestsFor = (url) => requests.filter((r) => r.url === url).length;

describe('warm', () => {
  it('passes a cached site and requests every listed URL twice, one GET at a time', async () => {
    const { failures, checked } = await run();
    expect(failures).toEqual([]);
    expect(checked).toBe(9);
    const urls = requests.map((r) => r.url);
    for (const url of Object.keys(routes)) expect(urls.filter((u) => u === url)).toHaveLength(2);
    expect(urls).toHaveLength(18);
    expect(pauses).toEqual([]);
    for (let i = 0; i < urls.length; i += 2) expect(urls[i]).toBe(urls[i + 1]);
    for (const request of requests) {
      expect(request.method).toBe('GET');
      expect(request.headers['user-agent']).toBe('site-check/1.0');
      expect(request.headers.cookie).toBeUndefined();
      expect(request.headers.authorization).toBeUndefined();
    }
  });

  const total = () => pauses.reduce((sum, ms) => sum + ms, 0);
  const never = (path, state = 'MISS') => `${path}: not served from the cache after 6 requests and 60 s of waiting (x-vercel-cache: ${state})`;

  // A page rendered on demand can still miss on the requests sent soon after the one that rendered it.
  it('passes a page that is cached only after more than 8 s of waiting', async () => {
    routes['/blogs'].cache = ['MISS'];
    const pause = async (ms) => {
      pauses.push(ms);
      if (total() > 8000) routes['/blogs'].cache = ['HIT'];
    };
    expect((await run({ pause })).failures).toEqual([]);
    expect(pauses).toEqual([5000, 10000]);
    expect(requestsFor('/blogs')).toBe(4);
  });

  it('fails a page that is never cached, after six requests and 60 s', async () => {
    routes['/blogs'].cache = ['MISS'];
    expect((await run()).failures).toEqual([never('/blogs')]);
    expect(requestsFor('/blogs')).toBe(6);
    expect(total()).toBeGreaterThanOrEqual(60_000);
  });

  it('requests every URL twice before the first pause, and the uncached ones share each pause', async () => {
    routes['/blogs'].cache = ['MISS'];
    routes['/about'].cache = ['MISS'];
    let atFirstPause;
    const pause = async (ms) => {
      atFirstPause ??= requests.length;
      pauses.push(ms);
    };
    expect((await run({ pause })).failures).toEqual([never('/about'), never('/blogs')]);
    expect(atFirstPause).toBe(18);
    expect(pauses).toEqual([5000, 10000, 15000, 30000]);
    expect(requestsFor('/about')).toBe(6);
    expect(requestsFor('/blogs')).toBe(6);
    expect(requests).toHaveLength(26);
  });

  it('fails a second answer that forbids caching, even if a later one would be a cached page', async () => {
    Object.assign(routes['/blogs'], { cache: ['MISS', 'MISS', 'HIT'], cacheControl: [PAGE, NO_STORE, PAGE] });
    expect((await run()).failures).toEqual([`/blogs: Cache-Control "${NO_STORE}" forbids shared caching`]);
    expect(requestsFor('/blogs')).toBe(2);
    expect(pauses).toEqual([]);
  });

  it.each([
    ['forbids caching', { cacheControl: [PAGE, PAGE, NO_STORE] }, `Cache-Control "${NO_STORE}" forbids shared caching`],
    ['is an error', { status: [200, 200, 500] }, 'status 500'],
  ])('fails at once when a later answer %s', async (_name, change, reason) => {
    Object.assign(routes['/blogs'], { cache: ['MISS', 'MISS', 'MISS'], ...change });
    expect((await run()).failures).toEqual([`/blogs: ${reason}`]);
    expect(requestsFor('/blogs')).toBe(3);
    expect(pauses).toEqual([5000]);
  });

  it('fails at once when a later request throws', async () => {
    routes['/blogs'].cache = ['MISS'];
    let calls = 0;
    const fetch = async (url, init) => {
      if (url.pathname === '/blogs' && (calls += 1) === 3) throw new TypeError('fetch failed');
      return globalThis.fetch(url, init);
    };
    expect((await run({ fetch })).failures).toEqual(['/blogs: request failed (TypeError)']);
    expect(calls).toBe(3);
    expect(pauses).toEqual([5000]);
  });

  it('fails when the answer says nothing about the cache', async () => {
    delete routes['/blogs'].cache;
    expect((await run()).failures).toEqual([never('/blogs', 'none')]);
  });

  it('fails when Cache-Control differs from the table', async () => {
    routes['/about'].cacheControl = 'public, max-age=60';
    expect((await run()).failures).toEqual([`/about: Cache-Control is "public, max-age=60", expected "${PAGE}"`]);
  });

  it('accepts the same directives in another order and spacing', async () => {
    routes['/about'].cacheControl = 'must-revalidate,max-age=0, Public';
    expect((await run()).failures).toEqual([]);
  });

  it.each([NO_STORE, 'no-store', 'private, max-age=0'])('fails on "%s" whatever the table says', async (value) => {
    routes['/about'].cacheControl = value;
    const rows = [{ pattern: '^/about$', cacheControl: value }, { pattern: '.*', cacheControl: PAGE }];
    const { failures } = await run({ table: { rows, extraPaths: [] } });
    expect(failures).toEqual([`/about: Cache-Control "${value}" forbids shared caching`]);
  });

  it('fails a redirect on a URL that lists none', async () => {
    routes['/about'] = moved('/blogs');
    expect((await run()).failures).toEqual(['/about: redirect chain is longer than the 0 listed']);
  });

  it('fails a two-step redirect where one step is listed, and passes the listed one', async () => {
    routes['/about'] = moved('/about-2');
    routes['/about-2'] = moved('/about-3');
    routes['/about-3'] = ok();
    const rows = [{ pattern: '^/about$', cacheControl: PAGE, redirects: 1 }, { pattern: '.*', cacheControl: PAGE }];
    expect((await run({ table: { rows, extraPaths: [] } })).failures).toEqual(['/about: redirect chain is longer than the 1 listed']);
    routes['/about-2'] = ok();
    expect((await run({ table: { rows, extraPaths: [] } })).failures).toEqual([]);
  });

  it('never follows a redirect to another origin', async () => {
    routes['/about'] = moved('https://example.invalid/about');
    const rows = [{ pattern: '.*', cacheControl: PAGE, redirects: 5 }];
    expect((await run({ table: { rows, extraPaths: [] } })).failures).toEqual(['/about: redirects to another origin']);
  });

  it('fails an unreadable Location and still checks and reports the rest', async () => {
    routes['/about'] = moved('http://[');
    routes['/blogs'].cache = ['MISS', 'MISS'];
    expect((await run()).failures).toEqual([
      '/about: redirects to an unreadable URL',
      never('/blogs'),
    ]);
  });

  it('refuses a sitemap URL or category link on another origin without requesting it', async () => {
    routes['/sitemap.xml'].body += '<loc>https://example.invalid/blogs/x</loc>';
    routes['/categories/all'].body += '<a href="//example.invalid/categories/y">y</a>';
    const { failures } = await run();
    expect(failures).toEqual(['sitemap lists another origin: https://example.invalid/blogs/x']);
    expect(requests.map((r) => r.url)).not.toContain('/blogs/x');
  });

  it.each([
    ['an empty sitemap', '/sitemap.xml', '<urlset></urlset>', 'the sitemap lists no post'],
    ['a sitemap that is not XML', '/sitemap.xml', '<html>oops</html>', 'the sitemap lists no post'],
    ['no category link', '/categories/all', '<a href="/categories/all">all</a>', '/categories/all links to no category'],
  ])('fails on %s', async (_name, path, body, message) => {
    routes[path].body = body;
    expect((await run()).failures).toContain(message);
  });

  it('fails a URL that no table row covers', async () => {
    const rows = [{ pattern: '^/(?!about$)', cacheControl: PAGE }];
    expect((await run({ table: { rows, extraPaths: [] } })).failures).toEqual(['/about: no row in the Cache-Control table']);
  });

  it('also requests the extra paths of the table', async () => {
    const rows = [{ pattern: '.*', cacheControl: PAGE }];
    const { failures } = await run({ table: { rows, extraPaths: ['/an-extra-path'] } });
    expect(failures).toEqual(['/an-extra-path: status 404']);
  });

  it('fails when the stored joke deck is the answer to another method', async () => {
    routes['/api/jokes/deck/1'].status = 405;
    expect((await run()).failures).toEqual(['/api/jokes/deck/1: status 405']);
  });

  it('reports an error status and a hanging request, and still checks the rest', async () => {
    routes['/about'].status = 500;
    routes['/blogs'].hang = true;
    const { failures } = await run({ timeoutMs: 200 });
    expect(failures).toHaveLength(2);
    expect(failures[0]).toBe('/about: status 500');
    expect(failures[1]).toMatch(/^\/blogs: request failed/);
    expect(requests.map((r) => r.url)).toContain('/categories/react');
  });
});

describe('the Cache-Control table', () => {
  const rowFor = (path) => table.rows.find((row) => new RegExp(row.pattern).test(path));

  it.each([
    '/', '/about', '/blogs', '/contact', '/jokes', '/portfolio', '/privacy-policy', '/blogs/a-post',
    '/categories/all', '/categories/react', '/sitemap.xml', '/feed.xml', '/api/jokes/deck/1',
  ])('covers %s', (path) => {
    expect(rowFor(path).cacheControl).toBe(PAGE);
  });

  it.each(['/assets/resume.pdf', '/api/resume/download'])('covers %s with the header of next.config.js', (path) => {
    expect(rowFor(path).cacheControl).toBe('public, max-age=3600');
  });

  it('says of every row whether it has been seen in production', () => {
    for (const row of table.rows) {
      expect(typeof row.provisional).toBe('boolean');
      expect(row.note).toBeTruthy();
      expect(row.cacheControl).not.toMatch(/no-store|private|s-maxage/);
    }
  });

  it('does not cover paths it was not written for', () => {
    expect(rowFor('/admin/jokes')).toBeUndefined();
    expect(rowFor('/api/blogs')).toBeUndefined();
  });
});

describe('keepalive', () => {
  const PATH = '/api/comments/site-keepalive';
  const answer = (extra) => ({ status: 200, body: '[]', cache: ['MISS'], cacheControl: PAGE, ...extra });

  it('passes on a JSON array from the function, with one GET', async () => {
    routes[PATH] = answer();
    expect((await keepalive({ origin })).failures).toEqual([]);
    expect(requests.map((r) => [r.method, r.url])).toEqual([['GET', PATH]]);
    expect(requests[0].headers['user-agent']).toBe('site-check/1.0');
  });

  it.each([
    ['a redirect', { ...moved('/elsewhere') }, 'status 308'],
    ['a failed query', answer({ status: 500, body: '{"error":"Failed to fetch comments"}' }), 'status 500'],
    ['a body that is not an array', answer({ body: '{}' }), 'the body is not a JSON array'],
    ['a body that is not JSON', answer({ body: '<html>' }), 'the body is not a JSON array'],
    ['a cached answer, which runs no query', answer({ cache: ['HIT'] }), 'answered from the cache (HIT), so no query ran'],
  ])('fails on %s', async (_name, route, reason) => {
    routes[PATH] = route;
    expect((await keepalive({ origin })).failures).toEqual([`${PATH}: ${reason}`]);
    expect(requests).toHaveLength(1);
  });
});

describe('the command', () => {
  const log = () => {};

  it.each(['warm', 'keepalive'])('%s sends GET requests to the fixed host only', async (mode) => {
    const seen = [];
    const fetch = async (url, init) => {
      seen.push({ url: String(url), method: init.method, redirect: init.redirect });
      return new Response('', { status: 503 });
    };
    expect(await main([mode], { fetch, log })).toBe(1);
    expect(SITE_ORIGIN).toBe('https://www.byjc.dev');
    expect(seen.length).toBeGreaterThan(0);
    for (const request of seen) {
      expect(new URL(request.url).origin).toBe(SITE_ORIGIN);
      expect(request).toMatchObject({ method: 'GET', redirect: 'manual' });
    }
  });

  // A run stopped by the job's time limit must already have said what failed.
  it('prints each failure as an error annotation when it is found, not at the end', async () => {
    const lines = [];
    let printedBeforeFeed;
    const fetch = async (url) => {
      if (url.pathname === '/feed.xml') printedBeforeFeed = [...lines];
      return new Response('', { status: 503 });
    };
    expect(await main(['warm'], { fetch, log: (line) => lines.push(line) })).toBe(1);
    expect(printedBeforeFeed).toEqual(['::error::/sitemap.xml: status 503']);
    expect(lines.filter((line) => line === '::error::/sitemap.xml: status 503')).toHaveLength(1);
    expect(lines.at(-1)).toMatch(/^warm: .* failure\(s\)$/);
  });

  it('prints a failed query as an error annotation', async () => {
    const lines = [];
    const fetch = async () => new Response('', { status: 503 });
    expect(await main(['keepalive'], { fetch, log: (line) => lines.push(line) })).toBe(1);
    expect(lines[0]).toBe('::error::/api/comments/site-keepalive: status 503');
    expect(lines).toHaveLength(2);
  });

  // Run as the workflow runs it: a script that does not notice it was started would exit 0 having done nothing.
  it('starts when run with node', () => {
    const script = fileURLToPath(new URL('./after-deploy.mjs', import.meta.url));
    const result = spawnSync(process.execPath, [script], { encoding: 'utf8' });
    expect(result.status).toBe(2);
    expect(result.stdout).toContain('Usage:');
  });

  it.each([[[]], [['https://example.invalid']], [['warm', 'https://example.invalid']]])('refuses %j without a request', async (argv) => {
    const fetch = async () => { throw new Error('must not be called'); };
    expect(await main(argv, { fetch, log })).toBe(2);
  });
});
