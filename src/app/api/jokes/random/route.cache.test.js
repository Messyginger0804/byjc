import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ rows: [], select: null, cache: new Map() }));

vi.mock('@/db/schema', () => ({ jokes: new Proxy({}, { get: (_, k) => `jokes.${String(k)}` }) }));
vi.mock('@/lib/drizzle', () => ({ default: { select: (...args) => m.select(...args) } }));
// Keeps a value until its tag is purged, as the data cache does.
vi.mock('next/cache', () => ({
    unstable_cache: (fn, key) => async () => {
        if (!m.cache.has(key.join())) m.cache.set(key.join(), await fn());
        return m.cache.get(key.join());
    },
    revalidateTag: () => m.cache.clear(),
}));

import { GET } from './route.js';

const request = () => new Request('https://example.test/api/jokes/random');

beforeEach(() => {
    m.cache.clear();
    m.rows = Array.from({ length: 60 }, (_, i) => ({ setup: `s${i}`, punchline: `p${i}` }));
    m.select = vi.fn((fields) => ({
        from: () => (fields.count
            ? Promise.resolve([{ count: m.rows.length }])
            : Object.assign(Promise.resolve(m.rows), {
                offset: (n) => ({ limit: () => Promise.resolve(m.rows.slice(n, n + 1)) }),
            })),
    }));
});

describe('GET /api/jokes/random caching', () => {
    it('asks the CDN to keep a joke for ten seconds and never serve it stale', async () => {
        const res = await GET(request());
        expect(res.headers.get('cache-control')).toBe('s-maxage=10');
    });

    it('reads the database once for many jokes', async () => {
        for (let i = 0; i < 5; i += 1) await GET(request());
        expect(m.select).toHaveBeenCalledTimes(1);
    });

    it('can pick any joke, not only the first fifty', async () => {
        vi.spyOn(Math, 'random').mockReturnValue(0.999);
        await expect((await GET(request())).json()).resolves.toMatchObject({ setup: 's59' });
        Math.random.mockRestore();
    });
});
