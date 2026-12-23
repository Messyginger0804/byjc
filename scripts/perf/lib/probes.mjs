// The decisions behind the harness probes. Pure functions, so they can be tested without a server.
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

export function sharedMaxAge(cacheControl) {
  const match = /(?:^|[\s,])s-maxage=(\d+)/.exec(cacheControl ?? '');
  return match ? Number(match[1]) : null;
}

/**
 * `before` is the first answer of a fresh server, taken before the post's publish time; `after` holds the
 * answers taken once it has passed. A shared cache window longer than the time left delays the post.
 */
export function judgeSchedule(before, after) {
  const window = sharedMaxAge(before.cacheControl);
  return {
    sharedMaxAge: window,
    secondsLeft: before.secondsLeft,
    // One second of slack: a window is whole seconds, and the time left is rounded up to them.
    outlivesPublishTime: window !== null && window > Math.ceil(before.secondsLeft) + 1,
    listedEarly: before.listed,
    live: after.some((answer) => answer.listed),
  };
}

/** The measured routes: all of them, or those named in `only`, plus `optional` paths a build may not have. */
export function selectRoutes(routes, only, optional) {
  const chosen = only ? routes.filter((route) => only.split(',').includes(route.key)) : routes;
  const extra = optional ? optional.split(',').map((path) => ({ key: path, path, optional: true })) : [];
  return [...chosen, ...extra];
}

export const isAbsentRoute = (route, status) => Boolean(route.optional) && status === 404;

export function documentSizes(body) {
  return {
    rawBytes: body.length,
    gzipBytes: gzipSync(body, { level: 9 }).length,
    brotliBytes: brotliCompressSync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length,
  };
}

export function mostCommon(values) {
  const counts = new Map();
  for (const value of values) {
    if (value !== null && value !== undefined) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}
