import { describe, expect, it } from 'vitest';
import { assertBenchSite, benchOrigin, classifyRequest, resolverRules, summarizeRequests } from './requests.mjs';

const page = 'http://localhost:3410';

describe('classifyRequest', () => {
  it.each([
    ['a full or segment prefetch', `${page}/about?_rsc=1x2y`, { RSC: '1', 'Next-Router-Prefetch': '1' }, 'prefetch'],
    ['a segment prefetch', `${page}/about?_rsc=1x2y`, { rsc: '1', 'next-router-segment-prefetch': '/_tree' }, 'prefetch'],
    ['an API call', `${page}/api/comments/a-post`, {}, 'api'],
    ['a navigation, which fetches RSC without a prefetch header', `${page}/about?_rsc=1x2y`, { rsc: '1' }, 'other'],
    ['a document', `${page}/about`, {}, 'other'],
    ['a chunk', `${page}/_next/static/chunks/a.js`, {}, 'other'],
    ['a page whose path only contains "api"', `${page}/blogs/api-design`, {}, 'other'],
  ])('labels %s', (_name, url, headers, expected) => {
    expect(classifyRequest(url, headers)).toBe(expected);
  });
});

describe('summarizeRequests', () => {
  it('counts prefetches and API calls with their bytes, and lists prefetched pages', () => {
    const prefetch = { 'next-router-prefetch': '1' };
    const summary = summarizeRequests([
      { url: `${page}/about?_rsc=a`, headers: prefetch, bytes: 100 },
      { url: `${page}/about?_rsc=b`, headers: prefetch, bytes: 40 },
      { url: `${page}/portfolio?_rsc=c`, headers: prefetch, bytes: 7 },
      { url: `${page}/api/jokes/random`, headers: {}, bytes: 30 },
      { url: `${page}/logo.png`, headers: {}, bytes: 999 },
    ]);
    expect(summary).toEqual({
      prefetch: { requests: 3, bytes: 147 },
      api: { requests: 1, bytes: 30 },
      prefetched: { '/about': 140, '/portfolio': 7 },
    });
  });
});

describe('bench site', () => {
  it('is localhost, and the only name the browser can resolve', () => {
    expect(benchOrigin(3410)).toBe(page);
    expect(resolverRules()).toBe('MAP * ~NOTFOUND , EXCLUDE localhost');
  });

  it('accepts a build made for localhost on the bench port', () => {
    expect(() => assertBenchSite({ NEXT_PUBLIC_PROD_URL: page }, 3410)).not.toThrow();
  });

  it.each([
    ['another host', 'https://www.byjc.dev'],
    ['the loopback address, which is another origin', 'http://127.0.0.1:3410'],
    ['another port', 'http://localhost:3000'],
    ['a host that only starts like localhost', 'http://localhost.example.com:3410'],
    ['nothing', undefined],
  ])('refuses %s', (_name, url) => {
    expect(() => assertBenchSite({ NEXT_PUBLIC_PROD_URL: url }, 3410)).toThrow(/NEXT_PUBLIC_PROD_URL/);
  });
});
