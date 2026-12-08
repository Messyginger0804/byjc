import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ db: { select: vi.fn() } }));

vi.mock('../../../../db/schema.js', () => ({
    blogs: new Proxy({}, { get: (_, k) => `blogs.${String(k)}` }),
}));
vi.mock('drizzle-orm', () => ({
    eq: (l, r) => ({ op: 'eq', l, r }),
    and: (...c) => ({ op: 'and', c }),
    lte: (l, r) => ({ op: 'lte', l, r }),
    sql: (s, ...v) => ({ op: 'sql', s, v }),
}));
vi.mock('@/lib/drizzle', () => ({ default: m.db }));

import { GET, OPTIONS } from './route.js';

const request = (origin) =>
    new Request('https://example.test/api/blog-of-the-month', origin ? { headers: { origin } } : undefined);

const resolveRows = (rows) => {
    m.db.select.mockReturnValue({ from: () => ({ where: () => ({ limit: () => Promise.resolve(rows) }) }) });
};

beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('GET /api/blog-of-the-month', () => {
    it('returns the featured post with its public url', async () => {
        resolveRows([{ title: 'T', slug: 'my-post', description: 'D', image_url: '/i.png', tags: ['a', 'b'] }]);
        const res = await GET(request('https://www.byjc.dev'));
        expect(res.status).toBe(200);
        await expect(res.json()).resolves.toEqual({
            title: 'T',
            url: 'https://www.byjc.dev/blogs/my-post',
            snippet: 'D',
            image: '/i.png',
            tags: ['a', 'b'],
        });
        expect(res.headers.get('access-control-allow-origin')).toBe('https://www.byjc.dev');
    });

    it('returns an empty tag list when tags is not an array', async () => {
        resolveRows([{ title: 'T', slug: 's', description: 'D', image_url: null, tags: null }]);
        const body = await (await GET(request())).json();
        expect(body.tags).toEqual([]);
    });

    it('returns 404 when no post is featured, without CORS for an unknown origin', async () => {
        resolveRows([]);
        const res = await GET(request('https://evil.example'));
        expect(res.status).toBe(404);
        await expect(res.json()).resolves.toEqual({ error: 'No blog of the month set' });
        expect(res.headers.get('access-control-allow-origin')).toBeNull();
    });

    it('returns 500 when the database fails', async () => {
        m.db.select.mockImplementation(() => { throw new Error('db down'); });
        const res = await GET(request());
        expect(res.status).toBe(500);
        await expect(res.json()).resolves.toEqual({ error: 'Internal server error' });
    });
});

describe('OPTIONS /api/blog-of-the-month', () => {
    it('answers the preflight with 204', async () => {
        const res = await OPTIONS(request('https://byjc.dev'));
        expect(res.status).toBe(204);
        expect(res.headers.get('access-control-allow-methods')).toBe('GET, OPTIONS');
    });
});
