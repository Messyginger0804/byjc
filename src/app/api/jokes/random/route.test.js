import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ db: { select: vi.fn() } }));

vi.mock('@/db/schema', () => ({
    jokes: new Proxy({}, { get: (_, k) => `jokes.${String(k)}` }),
}));
vi.mock('drizzle-orm', () => ({ sql: (s, ...v) => ({ op: 'sql', s, v }) }));
vi.mock('@/lib/drizzle', () => ({ default: m.db }));

import { GET, OPTIONS } from './route.js';

const request = (origin) =>
    new Request('https://example.test/api/jokes/random', origin ? { headers: { origin } } : undefined);

// First select resolves the count; the second goes through from().offset().limit().
function mockSelects({ count, joke, offset = vi.fn() }) {
    m.db.select
        .mockReturnValueOnce({ from: () => Promise.resolve([{ count }]) })
        .mockReturnValueOnce({
            from: () => ({
                offset: (n) => {
                    offset(n);
                    return { limit: () => Promise.resolve(joke ? [joke] : []) };
                },
            }),
        });
    return offset;
}

beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('GET /api/jokes/random', () => {
    it('returns the public shape of the chosen joke, picking an offset inside the count', async () => {
        vi.spyOn(Math, 'random').mockReturnValue(0.99);
        const offset = mockSelects({ count: 4, joke: { setup: 'Why?', punchline: 'Because.' } });
        const res = await GET(request());
        expect(res.status).toBe(200);
        await expect(res.json()).resolves.toEqual({ setup: 'Why?', punchline: 'Because.', isOneLiner: false });
        expect(offset).toHaveBeenCalledWith(3);
        expect(res.headers.get('cache-control')).toMatch(/s-maxage=60/);
        Math.random.mockRestore();
    });

    it('flags a joke without a punchline as a one-liner', async () => {
        mockSelects({ count: 1, joke: { setup: 'Short one', punchline: '  ' } });
        const body = await (await GET(request())).json();
        expect(body).toEqual({ setup: 'Short one', punchline: null, isOneLiner: true });
    });

    it('answers null when there are no jokes', async () => {
        m.db.select.mockReturnValueOnce({ from: () => Promise.resolve([{ count: 0 }]) });
        const res = await GET(request());
        expect(res.status).toBe(200);
        await expect(res.json()).resolves.toBeNull();
        expect(m.db.select).toHaveBeenCalledTimes(1);
    });

    it('answers null when the chosen row has disappeared', async () => {
        mockSelects({ count: 3, joke: null });
        const res = await GET(request());
        await expect(res.json()).resolves.toBeNull();
    });

    it('allows a known origin and omits the header for an unknown one', async () => {
        mockSelects({ count: 0 });
        m.db.select.mockReset();
        m.db.select.mockReturnValue({ from: () => Promise.resolve([{ count: 0 }]) });
        const ok = await GET(request('https://www.byjc.dev'));
        expect(ok.headers.get('access-control-allow-origin')).toBe('https://www.byjc.dev');
        const bad = await GET(request('https://evil.example'));
        expect(bad.headers.get('access-control-allow-origin')).toBeNull();
    });

    it('returns 500 when the database fails', async () => {
        m.db.select.mockImplementation(() => { throw new Error('db down'); });
        const res = await GET(request());
        expect(res.status).toBe(500);
        await expect(res.json()).resolves.toEqual({ error: 'Failed to fetch random joke' });
    });
});

describe('OPTIONS /api/jokes/random', () => {
    it('answers the preflight with 204 and the allowed methods', async () => {
        const res = await OPTIONS(request('https://byjc.dev'));
        expect(res.status).toBe(204);
        expect(res.headers.get('access-control-allow-methods')).toBe('GET, OPTIONS');
        expect(res.headers.get('access-control-allow-origin')).toBe('https://byjc.dev');
    });
});
