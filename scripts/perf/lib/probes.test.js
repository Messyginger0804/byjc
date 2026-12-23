import { brotliCompressSync, constants, gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { documentSizes, isAbsentRoute, judgeSchedule, mostCommon, selectRoutes, sharedMaxAge } from './probes.mjs';
import { assertComparable } from './tables.mjs';

describe('sharedMaxAge', () => {
  it('reads s-maxage and nothing else', () => {
    expect(sharedMaxAge('s-maxage=300, stale-while-revalidate=31535700')).toBe(300);
    expect(sharedMaxAge('private, no-cache, max-age=0')).toBeNull();
    expect(sharedMaxAge(null)).toBeNull();
  });
});

describe('judgeSchedule', () => {
  it('reports a window longer than the time left, and whether the post appeared', () => {
    const before = { status: 200, cacheControl: 's-maxage=300', secondsLeft: 30, listed: false };
    expect(judgeSchedule(before, [{ listed: false }, { listed: true }]))
      .toEqual({ sharedMaxAge: 300, secondsLeft: 30, outlivesPublishTime: true, listedEarly: false, live: true });
    expect(judgeSchedule({ ...before, cacheControl: 's-maxage=30' }, [{ listed: false }, { listed: false }]))
      .toMatchObject({ outlivesPublishTime: false, live: false });
    expect(judgeSchedule({ ...before, cacheControl: 'private, no-store', listed: true }, [{ listed: true }]))
      .toMatchObject({ sharedMaxAge: null, outlivesPublishTime: false, listedEarly: true });
  });
});

describe('routes', () => {
  const known = [{ key: '/', path: '/' }, { key: '/about', path: '/about' }];

  it('keeps every route unless named, and appends the optional ones', () => {
    expect(selectRoutes(known)).toEqual(known);
    expect(selectRoutes(known, '/about', '/api/jokes/deck/1')).toEqual([
      known[1], { key: '/api/jokes/deck/1', path: '/api/jokes/deck/1', optional: true },
    ]);
  });

  it('skips only an optional route that the build does not have', () => {
    expect(isAbsentRoute({ optional: true }, 404)).toBe(true);
    expect(isAbsentRoute({ optional: true }, 200)).toBe(false);
    expect(isAbsentRoute({}, 404)).toBe(false);
  });
});

describe('documentSizes', () => {
  it('compresses a document at the highest levels', () => {
    const body = Buffer.from('<p>hello hello hello</p>'.repeat(50));
    expect(documentSizes(body)).toEqual({
      rawBytes: body.length,
      gzipBytes: gzipSync(body, { level: 9 }).length,
      brotliBytes: brotliCompressSync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length,
    });
  });
});

describe('mostCommon', () => {
  it('picks the value seen most often', () => {
    expect(mostCommon(['h1', 'img', 'img', null])).toBe('img');
    expect(mostCommon([null, undefined])).toBeNull();
  });
});

describe('assertComparable', () => {
  const file = (schemaVersion) => ({ schemaVersion });

  it('accepts files of one version', () => {
    expect(() => assertComparable([file(2), file(2)])).not.toThrow();
    expect(() => assertComparable([file(1)])).not.toThrow();
  });

  it('refuses mixed or unknown versions', () => {
    expect(() => assertComparable([file(1), file(2)])).toThrow(/schema version/);
    expect(() => assertComparable([file(3)])).toThrow(/schema version/);
  });
});
