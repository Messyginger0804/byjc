// Run by the Lighthouse workflow for a push to main, before it audits the live site. No dependencies.
//   node scripts/lighthouse-target.mjs wait   wait, at most 5 minutes, for the Production deployment of $SHA
//   node scripts/lighthouse-target.mjs post   write the path of one published post to $GITHUB_OUTPUT
// `wait` never fails the run: without that deployment (skipped or late), what is live is audited.
import { appendFileSync, realpathSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { SITE_ORIGIN } from './after-deploy.mjs';

const USER_AGENT = 'site-check/1.0';
const LIMIT_MS = 5 * 60_000;
const INTERVAL_MS = 15_000;
const REQUEST_TIMEOUT_MS = 10_000;

/** How long GitHub asks to be left alone, or 0 when the answer is not a rate limit. */
function rateLimitMs(response, now) {
  if (response.status !== 403 && response.status !== 429) return 0;
  const retryAfter = Number(response.headers.get('retry-after'));
  if (retryAfter > 0) return retryAfter * 1000;
  if (response.headers.get('x-ratelimit-remaining') !== '0') return 0;
  // `|| 0`: a reset that is not a number would make the pause NaN, and the loop would ask without waiting.
  return Math.max(1, (Number(response.headers.get('x-ratelimit-reset')) || 0) * 1000 - now);
}

/**
 * Resolves to { state: 'ready' } once a Production deployment of the commit has succeeded, to 'failed' when
 * all of them ended in an error, and to 'late' when neither happened within the limit.
 */
export async function waitForDeployment({
  repository, sha, token, apiUrl = 'https://api.github.com', fetch = globalThis.fetch,
  limitMs = LIMIT_MS, intervalMs = INTERVAL_MS, requestTimeoutMs = REQUEST_TIMEOUT_MS,
  now = Date.now, sleep = delay,
}) {
  const deadline = now() + limitMs;
  let limited = 0;

  async function read(path) {
    const response = await fetch(`${apiUrl}/repos/${repository}/${path}`, {
      headers: { accept: 'application/vnd.github+json', authorization: `Bearer ${token}`, 'user-agent': USER_AGENT },
      signal: AbortSignal.timeout(Math.max(1, Math.min(requestTimeoutMs, deadline - now()))),
    });
    if (!response.ok) {
      limited = rateLimitMs(response, now());
      throw new Error(`GitHub API answered ${response.status}`);
    }
    return response.json();
  }

  async function look() {
    const deployments = (await read(`deployments?sha=${sha}&per_page=100`))
      .filter(({ environment }) => environment.startsWith('Production'));
    const ended = [];
    for (const { id } of deployments) {
      const states = (await read(`deployments/${id}/statuses?per_page=100`)).map(({ state }) => state);
      // Any success counts: a later deployment turns an earlier one "inactive".
      if (states.includes('success')) return { state: 'ready' };
      // Newest first.
      if (states[0] === 'failure' || states[0] === 'error') ended.push(states[0]);
    }
    if (deployments.length && ended.length === deployments.length) {
      return { state: 'failed', reason: `the Production deployment ended in "${ended[0]}"` };
    }
    return null;
  }

  let reason;
  for (;;) {
    limited = 0;
    try {
      const result = await look();
      if (result) return result;
      reason = 'no successful Production deployment';
    } catch (error) {
      reason = error.message;
    }
    const pause = Math.max(intervalMs, limited);
    if (now() + pause >= deadline) return { state: 'late', reason: limited ? 'GitHub API rate limit' : reason };
    await sleep(pause);
  }
}

/** The path of the first post the sitemap lists. It is put into a command line, so the slug is restricted. */
export async function findPost({ origin = SITE_ORIGIN, fetch = globalThis.fetch, timeoutMs = 30_000 } = {}) {
  const response = await fetch(`${origin}/sitemap.xml`, {
    headers: { 'user-agent': USER_AGENT },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (response.status !== 200) throw new Error(`/sitemap.xml answered status ${response.status}`);
  for (const [, loc] of (await response.text()).matchAll(/<loc>\s*([^<]*?)\s*<\/loc>/g)) {
    const url = URL.parse(loc);
    if (url?.origin === origin && /^\/blogs\/[A-Za-z0-9_-]+$/.test(url.pathname)) return url.pathname;
  }
  throw new Error('the sitemap lists no post');
}

/** Returns the exit code. */
export async function main(argv, { env = process.env, log = console.log, ...options } = {}) {
  const mode = argv.length === 1 ? argv[0] : '';
  if (mode === 'wait') {
    const { GITHUB_REPOSITORY: repository, SHA: sha, GH_TOKEN: token, GITHUB_API_URL: apiUrl } = env;
    let result = { state: 'late', reason: 'GITHUB_REPOSITORY, SHA or GH_TOKEN is not set' };
    if (repository && sha && token) result = await waitForDeployment({ ...options, repository, sha, token, apiUrl });
    if (result.state === 'ready') log(`The Production deployment of ${sha} succeeded.`);
    else if (result.state === 'failed') log(`::warning::Not deployed: ${result.reason}. Lighthouse audits what is live.`);
    else log(`::notice::Not confirmed within 5 minutes (skipped or late): ${result.reason}. Lighthouse audits what is live.`);
    return 0;
  }
  if (mode === 'post') {
    try {
      const path = await findPost(options);
      appendFileSync(env.GITHUB_OUTPUT, `path=${path}\n`);
      log(`Auditing ${path}`);
      return 0;
    } catch (error) {
      log(`::error::No post to audit: ${error.message}`);
      return 1;
    }
  }
  log('Usage: node scripts/lighthouse-target.mjs wait|post');
  return 2;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2));
}
