// Checks the live site from outside. It only sends GET requests, to one fixed host, with no credentials.
//   node scripts/after-deploy.mjs warm       request every listed URL twice; an uncached one again, after pauses
//   node scripts/after-deploy.mjs keepalive  one request that runs a database query
// It has no dependencies, so the workflow runs it without installing anything.
// Cache windows are not checked: Vercel does not send s-maxage on to the client.
import { readFileSync, realpathSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

export const SITE_ORIGIN = 'https://www.byjc.dev';
export const table = JSON.parse(readFileSync(new URL('./after-deploy-table.json', import.meta.url), 'utf8'));

const USER_AGENT = 'site-check/1.0';
const TIMEOUT_MS = 30_000;
// A page rendered on demand can still miss on the request after the one that rendered it. Vercel's CDN cache page,
// writing about the Cache-Control of function responses (not about ISR), says: "On a cold cache, expect MISS, then
// HIT within 60 seconds." The delay on this site has not been measured. All uncached URLs share these pauses.
const PAUSES_MS = [5_000, 10_000, 15_000, 30_000];
// STALE is a cached answer being renewed; PRERENDER is the copy made by the build.
const CACHED = new Set(['HIT', 'STALE', 'PRERENDER']);
// The comments of a slug are never cached, and the query runs whether or not a post has that slug.
const KEEPALIVE_PATH = '/api/comments/site-keepalive';

async function get(url, { fetch, timeoutMs }) {
  try {
    const response = await fetch(url, {
      method: 'GET',
      redirect: 'manual',
      headers: { 'user-agent': USER_AGENT },
      signal: AbortSignal.timeout(timeoutMs),
    });
    return { status: response.status, headers: response.headers, body: await response.text() };
  } catch (error) {
    return { error: `request failed (${error.cause?.code ?? error.name})` };
  }
}

/** GET a path, following at most `allowed` redirects, none of them off the origin. */
async function follow(origin, path, allowed, options) {
  let url = new URL(origin + path);
  for (let hops = 0; ; hops += 1) {
    const response = await get(url, options);
    if (response.error) return response;
    const location = response.headers.get('location');
    if (response.status < 300 || response.status > 399 || !location) {
      return response.status === 200 ? response : { error: `status ${response.status}` };
    }
    const next = URL.parse(location, url);
    if (!next) return { error: 'redirects to an unreadable URL' };
    if (next.origin !== origin) return { error: 'redirects to another origin' };
    if (hops >= allowed) return { error: `redirect chain is longer than the ${allowed} listed` };
    url = next;
  }
}

const directives = (value) => value.toLowerCase().split(',').map((part) => part.trim()).filter(Boolean).sort().join(',');

/** One answer, held to every rule except the cache state. A path that breaks a rule fails here and gives null. */
async function ask(path, row, { origin, fail, options }) {
  const response = await follow(origin, path, row.redirects ?? 0, options);
  if (response.error) {
    fail(`${path}: ${response.error}`);
    return null;
  }
  const cacheControl = response.headers.get('cache-control') ?? '';
  let problem;
  if (/\b(no-store|private)\b/i.test(cacheControl)) problem = `Cache-Control "${cacheControl}" forbids shared caching`;
  else if (directives(cacheControl) !== directives(row.cacheControl)) problem = `Cache-Control is "${cacheControl}", expected "${row.cacheControl}"`;
  if (problem) fail(`${path}: ${problem}`);
  return { body: response.body, cache: response.headers.get('x-vercel-cache'), valid: !problem };
}

/**
 * Requests one path twice and returns the second body, or null when the path could not be read. A valid second answer
 * that did not come from the cache puts the path on the pending list.
 */
async function checkPath(path, context) {
  const { rows, fail, pending } = context;
  const row = rows.find((candidate) => new RegExp(candidate.pattern).test(path));
  if (!row) {
    fail(`${path}: no row in the Cache-Control table`);
    return null;
  }
  // Only the second answer is judged; the first may be the one that fills the cache.
  const first = await follow(context.origin, path, row.redirects ?? 0, context.options);
  if (first.error) {
    fail(`${path}: ${first.error}`);
    return null;
  }
  const second = await ask(path, row, context);
  if (!second) return null;
  if (second.valid && !CACHED.has(second.cache)) pending.push({ path, row, cache: second.cache });
  return second.body;
}

/** Pauses, then asks once more for each pending path, until all are cached or the pauses are used up. */
async function retry(context) {
  const { fail, pause } = context;
  let { pending } = context;
  let waited = 0;
  for (const ms of PAUSES_MS) {
    if (!pending.length) return;
    await pause(ms);
    waited += ms;
    const still = [];
    for (const { path, row } of pending) {
      const answer = await ask(path, row, context);
      if (answer?.valid && !CACHED.has(answer.cache)) still.push({ path, row, cache: answer.cache });
    }
    pending = still;
  }
  const requests = 2 + PAUSES_MS.length;
  for (const { path, cache } of pending) {
    fail(`${path}: not served from the cache after ${requests} requests and ${waited / 1000} s of waiting (x-vercel-cache: ${cache ?? 'none'})`);
  }
}

const unescape = (text) => text.replaceAll('&amp;', '&');

/** Collects failures and passes each one on at once: a run that is stopped part way has still said what failed. */
function collector(report) {
  const failures = [];
  const fail = (message) => {
    failures.push(message);
    report(message);
  };
  return { failures, fail };
}

/** Requests the sitemap, the feed, every page the sitemap lists and every category, one at a time. */
export async function warm({ origin = SITE_ORIGIN, table: expected = table, fetch = globalThis.fetch, timeoutMs = TIMEOUT_MS, pause = sleep, report = () => {} } = {}) {
  const { failures, fail } = collector(report);
  const done = new Set();
  const context = { origin, rows: expected.rows, fail, pause, pending: [], options: { fetch, timeoutMs } };
  const check = async (path) => {
    if (done.has(path)) return null;
    done.add(path);
    return checkPath(path, context);
  };

  const sitemap = await check('/sitemap.xml');
  await check('/feed.xml');
  const categories = await check('/categories/all');

  const listed = [];
  for (const [, loc] of (sitemap ?? '').matchAll(/<loc>\s*([^<]*?)\s*<\/loc>/g)) {
    const url = URL.parse(unescape(loc));
    if (url?.origin === origin) listed.push(url.pathname + url.search);
    else fail(`sitemap lists another origin: ${url?.href ?? 'an unreadable URL'}`);
  }
  // Without these two, a broken sitemap or category page would leave nothing to check and pass.
  if (sitemap !== null && !listed.some((path) => path.startsWith('/blogs/'))) fail('the sitemap lists no post');

  const links = [...(categories ?? '').matchAll(/href="(\/categories\/[^"#?]+)"/g)].map(([, href]) => new URL(origin + unescape(href)).pathname);
  if (categories !== null && !links.some((path) => path !== '/categories/all')) fail('/categories/all links to no category');

  for (const path of [...listed, ...links, ...expected.extraPaths]) await check(path);
  await retry(context);
  return { failures, checked: done.size };
}

/** One query a day, so that the database project is not seen as idle. */
export async function keepalive({ origin = SITE_ORIGIN, fetch = globalThis.fetch, timeoutMs = TIMEOUT_MS, report = () => {} } = {}) {
  const { failures, fail: add } = collector(report);
  const response = await get(new URL(origin + KEEPALIVE_PATH), { fetch, timeoutMs });
  const fail = (reason) => {
    add(`${KEEPALIVE_PATH}: ${reason}`);
    return { failures, checked: 1 };
  };
  // A redirect is not followed: the answer has to come from the route that runs the query.
  if (response.error) return fail(response.error);
  if (response.status !== 200) return fail(`status ${response.status}`);
  const cache = response.headers.get('x-vercel-cache');
  if (CACHED.has(cache)) return fail(`answered from the cache (${cache}), so no query ran`);
  let rows;
  try {
    rows = JSON.parse(response.body);
  } catch {
    rows = null;
  }
  return Array.isArray(rows) ? { failures, checked: 1 } : fail('the body is not a JSON array');
}

const MODES = { warm, keepalive };

/** Returns the exit code. The only argument is the mode: the host cannot be chosen from outside. */
export async function main(argv, { fetch = globalThis.fetch, log = console.log } = {}) {
  if (argv.length !== 1 || !Object.hasOwn(MODES, argv[0])) {
    log('Usage: node scripts/after-deploy.mjs warm|keepalive');
    return 2;
  }
  // "::error::" makes GitHub show the line on the run's summary page.
  const report = (failure) => log(`::error::${failure}`);
  const { failures, checked } = await MODES[argv[0]]({ fetch, report });
  log(`${argv[0]}: ${checked} URL(s) on ${SITE_ORIGIN}, ${failures.length} failure(s)`);
  return failures.length ? 1 : 0;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2));
}
