// The script's real targets are the GitHub API and the live site, so here it runs against a fake server on 127.0.0.1.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findPost, main, waitForDeployment } from './lighthouse-target.mjs';

const SHA = 'a'.repeat(40);
const LIST = `/repos/me/site/deployments?sha=${SHA}&per_page=100`;
const STATUSES = (id) => `/repos/me/site/deployments/${id}/statuses?per_page=100`;

let server;
let origin;
let requests;
// path -> answers, one per request; the last one repeats.
let routes;
let clock;

const json = (body, status = 200, headers = {}) => ({ status, body: JSON.stringify(body), headers });
const deployment = (id, environment = 'Production') => ({ id, environment });
const states = (...list) => json(list.map((state) => ({ state })));

beforeEach(async () => {
  requests = [];
  routes = {};
  clock = 0;
  server = createServer((req, res) => {
    const seen = requests.filter((r) => r.url === req.url).length;
    requests.push({ url: req.url, method: req.method, headers: req.headers, at: clock });
    const answers = routes[req.url];
    if (!answers) return res.writeHead(404).end();
    const answer = answers[Math.min(seen, answers.length - 1)];
    if (answer.hang) return undefined;
    res.writeHead(answer.status, answer.headers);
    return res.end(answer.body);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
});

afterEach(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

// The clock moves only when the script sleeps.
const timing = () => ({ now: () => clock, sleep: async (ms) => { clock += ms; } });
const options = (extra = {}) => ({ apiUrl: origin, repository: 'me/site', sha: SHA, token: 'job-token', ...timing(), ...extra });
const wait = (extra) => waitForDeployment(options(extra));

describe('waitForDeployment', () => {
  it('returns as soon as the production deployment has succeeded, reading with the job token', async () => {
    routes[LIST] = [json([deployment(1)])];
    routes[STATUSES(1)] = [states('success', 'pending')];
    expect(await wait()).toEqual({ state: 'ready' });
    expect(requests.map((r) => r.url)).toEqual([LIST, STATUSES(1)]);
    for (const request of requests) {
      expect(request.method).toBe('GET');
      expect(request.headers.authorization).toBe('Bearer job-token');
    }
  });

  it('polls until the deployment appears and succeeds', async () => {
    routes[LIST] = [json([]), json([deployment(1)])];
    routes[STATUSES(1)] = [states('in_progress'), states('success', 'in_progress')];
    expect(await wait()).toEqual({ state: 'ready' });
    expect(clock).toBe(30_000);
  });

  it('counts a success that a later deployment has since replaced', async () => {
    routes[LIST] = [json([deployment(1, 'Production – byjc')])];
    routes[STATUSES(1)] = [states('inactive', 'success')];
    expect(await wait()).toEqual({ state: 'ready' });
  });

  it('ignores preview deployments of the same commit', async () => {
    routes[LIST] = [json([deployment(2, 'Preview')])];
    routes[STATUSES(2)] = [states('success')];
    expect((await wait()).state).toBe('late');
    expect(requests.every((r) => r.url === LIST)).toBe(true);
  });

  it.each(['failure', 'error'])('stops at once when the production deployment ended in %s', async (state) => {
    routes[LIST] = [json([deployment(1)])];
    routes[STATUSES(1)] = [states(state, 'pending')];
    expect(await wait()).toEqual({ state: 'failed', reason: `the Production deployment ended in "${state}"` });
    expect(clock).toBe(0);
  });

  it('gives up after five minutes when there is no deployment', async () => {
    routes[LIST] = [json([])];
    expect(await wait()).toEqual({ state: 'late', reason: 'no successful Production deployment' });
    expect(Math.max(...requests.map((r) => r.at))).toBeLessThanOrEqual(300_000);
    expect(requests.length).toBeGreaterThanOrEqual(20);
    expect(clock).toBeLessThanOrEqual(300_000);
  });

  it('retries an API error and reports the last one if it lasts', async () => {
    routes[LIST] = [json({}, 502), json([deployment(1)])];
    routes[STATUSES(1)] = [states('success')];
    expect(await wait()).toEqual({ state: 'ready' });

    routes[LIST] = [json({}, 500)];
    expect(await wait()).toEqual({ state: 'late', reason: 'GitHub API answered 500' });
  });

  it('waits as long as a rate limit asks', async () => {
    routes[LIST] = [json({}, 429, { 'retry-after': '60' }), json([deployment(1)])];
    routes[STATUSES(1)] = [states('success')];
    expect(await wait()).toEqual({ state: 'ready' });
    expect(clock).toBe(60_000);
  });

  it('does not keep asking when the rate limit outlasts the wait', async () => {
    routes[LIST] = [json({}, 403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '3600' })];
    expect(await wait()).toEqual({ state: 'late', reason: 'GitHub API rate limit' });
    expect(requests).toHaveLength(1);
  });

  it('keeps its interval when the rate limit reset is not a number', async () => {
    routes[LIST] = [json({}, 403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': 'soon' })];
    const pauses = [];
    // Bounded here, so that a pause that never reaches the limit fails the test instead of asking for ever.
    const sleep = async (ms) => {
      if (pauses.push(ms) > 30) throw new Error('still asking');
      clock += ms;
    };
    expect(await wait({ sleep })).toEqual({ state: 'late', reason: 'GitHub API rate limit' });
    expect(pauses.every((ms) => ms === 15_000)).toBe(true);
    expect(requests).toHaveLength(pauses.length + 1);
  });

  it('bounds a request that never answers', async () => {
    routes[LIST] = [{ hang: true }, json([deployment(1)])];
    routes[STATUSES(1)] = [states('success')];
    expect(await wait({ requestTimeoutMs: 100 })).toEqual({ state: 'ready' });
  });
});

const sitemap = (...paths) => ({ status: 200, headers: {}, body: `<urlset>${paths.map((p) => `<url><loc>${p.startsWith('http') ? p : origin + p}</loc></url>`).join('')}</urlset>` });

describe('findPost', () => {
  it('returns the path of the first post in the sitemap', async () => {
    routes['/sitemap.xml'] = [sitemap('', '/blogs', 'https://elsewhere.example/blogs/no', '/blogs/first-post', '/blogs/second')];
    expect(await findPost({ origin })).toBe('/blogs/first-post');
    expect(requests[0].headers.authorization).toBeUndefined();
  });

  // The path goes into a command line.
  it('passes over a slug with characters outside letters, digits, "-" and "_"', async () => {
    routes['/sitemap.xml'] = [sitemap('/blogs/a$(id)', '/blogs/a%20b', '/blogs/a/b', '/blogs/Good_1-b')];
    expect(await findPost({ origin })).toBe('/blogs/Good_1-b');
  });

  it('refuses a sitemap without a post, and an answer that is not 200', async () => {
    routes['/sitemap.xml'] = [sitemap('/blogs')];
    await expect(findPost({ origin })).rejects.toThrow('the sitemap lists no post');
    routes['/sitemap.xml'] = [{ status: 500, headers: {}, body: '' }];
    await expect(findPost({ origin })).rejects.toThrow('status 500');
  });
});

describe('main', () => {
  const env = () => ({ GITHUB_API_URL: origin, GITHUB_REPOSITORY: 'me/site', SHA, GH_TOKEN: 'job-token' });
  const run = async (argv, extra = {}) => {
    const lines = [];
    const code = await main(argv, { env: env(), log: (line) => lines.push(line), origin, ...timing(), ...extra });
    return { code, lines };
  };

  it.each([
    ['ready', () => states('success'), /^The Production deployment of a{40} succeeded\.$/],
    ['failed', () => states('failure'), /^::warning::.*"failure".*what is live/],
    ['late', () => states('in_progress'), /^::notice::.*within 5 minutes.*skipped or late.*what is live/],
  ])('wait never fails the run: %s', async (_state, answer, message) => {
    routes[LIST] = [json([deployment(1)])];
    routes[STATUSES(1)] = [answer()];
    const { code, lines } = await run(['wait']);
    expect(code).toBe(0);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(message);
    expect(lines[0]).not.toContain('job-token');
  });

  it('wait passes without its variables, and says so', async () => {
    const { code, lines } = await run(['wait'], { env: {} });
    expect(code).toBe(0);
    expect(lines[0]).toMatch(/^::notice::.*what is live/);
    expect(requests).toEqual([]);
  });

  it('post writes the path to the step output, and fails when there is none', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'lighthouse-target-'));
    try {
      const output = path.join(dir, 'output');
      routes['/sitemap.xml'] = [sitemap('/blogs/first-post')];
      expect((await run(['post'], { env: { GITHUB_OUTPUT: output } })).code).toBe(0);
      expect(readFileSync(output, 'utf8')).toBe('path=/blogs/first-post\n');
      routes['/sitemap.xml'] = [sitemap()];
      const failed = await run(['post'], { env: { GITHUB_OUTPUT: output } });
      expect(failed.code).toBe(1);
      expect(failed.lines).toEqual(['::error::No post to audit: the sitemap lists no post']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('refuses another mode from the command line', () => {
    const script = fileURLToPath(new URL('./lighthouse-target.mjs', import.meta.url));
    const child = spawnSync(process.execPath, [script, 'other'], { encoding: 'utf8', env: {} });
    expect(child.status).toBe(2);
    expect(child.stdout).toContain('Usage');
  });
});
