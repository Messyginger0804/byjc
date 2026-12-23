import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ db: { select: vi.fn() } }));

vi.mock('@/db/schema', () => ({
    jokes: new Proxy({}, { get: (_, k) => `jokes.${String(k)}` }),
}));
vi.mock('next/cache', () => ({ unstable_cache: (fn) => fn, revalidateTag: vi.fn() }));
vi.mock('@/lib/drizzle', () => ({ default: m.db }));

import { GET, OPTIONS } from './route.js';

const request = (origin) =>
    new Request('https://example.test/api/jokes/random', origin ? { headers: { origin } } : undefined);

// The route reads the whole list once and picks from it.
function mockList(list) {
    m.db.select.mockReturnValue({ from: () => Promise.resolve(list) });
}

beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('GET /api/jokes/random', () => {
    it('returns the public shape of the chosen joke', async () => {
        vi.spyOn(Math, 'random').mockReturnValue(0.99);
        mockList([{ setup: 'First', punchline: 'One.' }, { setup: 'Why?', punchline: 'Because.' }]);
        const res = await GET(request());
        expect(res.status).toBe(200);
        await expect(res.json()).resolves.toEqual({ setup: 'Why?', punchline: 'Because.', isOneLiner: false });
        Math.random.mockRestore();
    });

    it('flags a joke without a punchline as a one-liner', async () => {
        mockList([{ setup: 'Short one', punchline: '  ' }]);
        const body = await (await GET(request())).json();
        expect(body).toEqual({ setup: 'Short one', punchline: null, isOneLiner: true });
    });

    it('answers null when there are no jokes', async () => {
        mockList([]);
        const res = await GET(request());
        expect(res.status).toBe(200);
        await expect(res.json()).resolves.toBeNull();
    });

    it('allows a known origin and gives an unknown one no CORS header', async () => {
        mockList([]);
        const ok = await GET(request('https://www.byjc.dev'));
        expect(ok.headers.get('access-control-allow-origin')).toBe('https://www.byjc.dev');
        expect(ok.headers.get('vary')).toBe('Origin');
        const bad = await GET(request('https://evil.example'));
        expect(bad.headers.get('access-control-allow-origin')).toBeNull();
    });

    // The answer may be kept by a shared cache: without Vary, a copy made for one origin would answer every other.
    it.each([['without an Origin', undefined], ['from a foreign Origin', 'https://evil.example']])(
        'varies on the origin %s',
        async (_name, origin) => {
            mockList([{ setup: 'Why?', punchline: 'Because.' }]);
            const res = await GET(request(origin));
            expect(res.headers.get('cache-control')).toBe('s-maxage=10');
            expect(res.headers.get('vary')).toBe('Origin');
            expect(res.headers.get('access-control-allow-origin')).toBeNull();
            const preflight = await OPTIONS(request(origin));
            expect(preflight.headers.get('vary')).toBe('Origin');
            expect(preflight.headers.get('access-control-allow-origin')).toBeNull();
        },
    );

    it('varies on the origin when there are no jokes', async () => {
        mockList([]);
        expect((await GET(request())).headers.get('vary')).toBe('Origin');
    });

    it('returns 500 when the database fails', async () => {
        m.db.select.mockImplementation(() => { throw new Error('db down'); });
        const res = await GET(request());
        expect(res.status).toBe(500);
        await expect(res.json()).resolves.toEqual({ error: 'Failed to fetch random joke' });
        expect(res.headers.get('vary')).toBe('Origin');
    });
});

describe('OPTIONS /api/jokes/random', () => {
    it('answers the preflight with 204 and the allowed methods', async () => {
        const res = await OPTIONS(request('https://byjc.dev'));
        expect(res.status).toBe(204);
        expect(res.headers.get('access-control-allow-methods')).toBe('GET, OPTIONS');
        expect(res.headers.get('access-control-allow-origin')).toBe('https://byjc.dev');
        expect(res.headers.get('vary')).toBe('Origin');
    });
});
