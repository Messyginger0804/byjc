import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ from: vi.fn(), options: null }));

vi.mock('@/db/schema', () => ({ jokes: new Proxy({}, { get: (_, k) => `jokes.${String(k)}` }) }));
vi.mock('@/lib/drizzle', () => ({ default: { select: () => ({ from: m.from }) } }));
vi.mock('next/cache', () => ({
    unstable_cache: (fn, _key, options) => { m.options = options; return fn; },
    revalidateTag: vi.fn(),
}));

import * as route from './[version]/route.js';

const rows = Array.from({ length: 60 }, (_, i) => ({ setup: `s${i}`, punchline: i === 59 ? ' ' : `p${i}` }));
const get = (version) => route.GET(new Request(`https://example.test/api/jokes/deck/${version}`), {
    params: Promise.resolve({ version }),
});

beforeEach(() => { m.from.mockReset().mockResolvedValue(rows); });

describe('GET /api/jokes/deck/[version]', () => {
    it('is an on-demand static route with a one day window and a GET handler only', () => {
        expect(route.generateStaticParams()).toEqual([]);
        expect(route.revalidate).toBe(86400);
        expect(Object.keys(route).sort()).toEqual(['GET', 'generateStaticParams', 'revalidate']);
        expect(m.options).toEqual({ revalidate: 86400, tags: ['jokes'] });
    });

    it('answers fifty different jokes in the public shape, drawn from all of them', async () => {
        vi.spyOn(Math, 'random').mockReturnValue(0);
        const res = await get('1');
        const deck = await res.json();
        expect(res.status).toBe(200);
        expect(deck).toHaveLength(50);
        expect(new Set(deck.map((joke) => joke.setup)).size).toBe(50);
        expect(deck.some((joke) => Number(joke.setup.slice(1)) >= 50)).toBe(true);
        for (const joke of deck) {
            expect(Object.keys(joke).sort()).toEqual(['isOneLiner', 'punchline', 'setup']);
        }
        Math.random.mockRestore();
    });

    it('answers an empty list when there are no jokes', async () => {
        m.from.mockResolvedValue([]);
        await expect((await get('1')).json()).resolves.toEqual([]);
    });

    it.each(['2', '01', 'x'])('answers 404 for version %s without reading the database', async (version) => {
        expect((await get(version)).status).toBe(404);
        expect(m.from).not.toHaveBeenCalled();
    });

    it('throws when the query fails, so nothing is stored', async () => {
        m.from.mockRejectedValue(new Error('db down'));
        await expect(get('1')).rejects.toThrow('db down');
    });
});
