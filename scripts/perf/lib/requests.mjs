// Which site the bench browser visits, and what kind of request each one is. Pure functions.

// The build writes NEXT_PUBLIC_PROD_URL into the header links. The browser has to be on that same origin, or Next
// treats the links as external: they are then not prefetched, and a click loads a whole document.
export const BENCH_HOST = 'localhost';
export const benchOrigin = (port) => `http://${BENCH_HOST}:${port}`;

/** Chromium's rule list: every name fails to resolve except the bench site's, so a run contacts nothing else. */
export const resolverRules = () => `MAP * ~NOTFOUND , EXCLUDE ${BENCH_HOST}`;

export function assertBenchSite(env, port) {
  const url = env.NEXT_PUBLIC_PROD_URL;
  if (!url || !URL.canParse(url) || new URL(url).origin !== benchOrigin(port)) {
    throw new Error(`NEXT_PUBLIC_PROD_URL must be ${benchOrigin(port)} (it is ${url || 'not set'}): `
      + 'otherwise the browser visits an origin the header links do not point to.');
  }
}

const PREFETCH_HEADERS = new Set(['next-router-prefetch', 'next-router-segment-prefetch']);

/** 'api', 'prefetch' (an RSC request the router made ahead of a click) or 'other'. */
export function classifyRequest(url, headers = {}) {
  const { pathname, searchParams } = new URL(url);
  if (pathname.startsWith('/api/')) return 'api';
  if (searchParams.has('_rsc') && Object.keys(headers).some((name) => PREFETCH_HEADERS.has(name.toLowerCase()))) return 'prefetch';
  return 'other';
}

/** Count and bytes of prefetches and API calls, and the bytes prefetched for each page. */
export function summarizeRequests(requests) {
  const summary = { prefetch: { requests: 0, bytes: 0 }, api: { requests: 0, bytes: 0 }, prefetched: {} };
  for (const { url, headers, bytes } of requests) {
    const kind = classifyRequest(url, headers);
    if (kind === 'other') continue;
    summary[kind].requests += 1;
    summary[kind].bytes += bytes;
    if (kind === 'prefetch') {
      const { pathname } = new URL(url);
      summary.prefetched[pathname] = (summary.prefetched[pathname] ?? 0) + bytes;
    }
  }
  return summary;
}
