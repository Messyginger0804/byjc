import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ rows: vi.fn() }));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn(), unstable_cache: (fn) => fn }));
vi.mock('@/lib/queries/blogs', () => ({ getPublishedRows: m.rows, getPublishedRowBySlug: vi.fn() }));

import { GET, OPTIONS } from './route.js';

const request = (origin) =>
    new Request('https://example.test/api/blog-of-the-month', origin ? { headers: { origin } } : undefined);

const PAST = '2026-01-01T00:00:00Z';
const featured = (over) => ({ featured_slot: 'featured-main', published_at: PAST, ...over });
const resolveRows = (rows) => m.rows.mockResolvedValue(rows);

beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('GET /api/blog-of-the-month', () => {
    it('returns the featured post with its public url', async () => {
        resolveRows([
            featured({ title: 'Other', slug: 'other', featured_slot: 'featured-secondary-1' }),
            featured({ title: 'T', slug: 'my-post', description: 'D', image_url: '/i.png', tags: ['a', 'b'] }),
        ]);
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
        resolveRows([featured({ title: 'T', slug: 's', description: 'D', image_url: null, tags: null })]);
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

    it('does not name a featured post before its publish time', async () => {
        resolveRows([featured({ title: 'Soon', slug: 'soon', published_at: new Date(Date.now() + 60_000).toISOString() })]);
        expect((await GET(request())).status).toBe(404);
    });

    it('varies on the origin in every answer, so a shared cache never mixes them up', async () => {
        resolveRows([]);
        for (const origin of [undefined, 'https://evil.example', 'https://www.byjc.dev']) {
            expect((await GET(request(origin))).headers.get('vary')).toBe('Origin');
            expect((await OPTIONS(request(origin))).headers.get('vary')).toBe('Origin');
        }
    });

    it('returns 500 when the database fails', async () => {
        m.rows.mockRejectedValue(new Error('db down'));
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
