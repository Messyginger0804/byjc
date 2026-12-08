import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
    db: { select: vi.fn(), transaction: vi.fn() },
    auth: vi.fn(),
    runFeatured: vi.fn(),
    revalidate: vi.fn(),
}));

vi.mock('../../../../../db/schema.js', () => ({
    blogs: new Proxy({}, { get: (_, k) => `blogs.${String(k)}` }),
}));
vi.mock('drizzle-orm', () => ({
    eq: (l, r) => ({ op: 'eq', l, r }),
    and: (...c) => ({ op: 'and', c }),
    lte: (l, r) => ({ op: 'lte', l, r }),
    ne: (l, r) => ({ op: 'ne', l, r }),
    sql: (s, ...v) => ({ op: 'sql', s, v }),
}));
vi.mock('@/lib/drizzle', () => ({ default: m.db }));
vi.mock('@/lib/blogApiAuth', () => ({ requireBlogApiAuth: m.auth }));
vi.mock('@/lib/blogTransactions', () => ({ runFeaturedSlotTransaction: m.runFeatured }));
vi.mock('@/lib/revalidateBlogs', () => ({ revalidateBlogPaths: m.revalidate }));

import * as route from './route.js';
import { PATCH } from './route.js';

const params = (slug = 'hello-world') => ({ params: Promise.resolve({ slug }) });

const req = (body, { raw } = {}) =>
    new Request('https://example.test/api/blogs/hello-world', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: raw ?? JSON.stringify(body),
    });

// A transaction whose lock query returns `existing` and whose final select returns `final`.
function makeTx({ existing, final }) {
    const calls = { sets: [] };
    const selects = [existing, final ? [final] : []];
    const tx = {
        select: vi.fn(() => {
            const rows = selects.shift();
            const chain = { from: () => chain, where: () => chain, for: () => Promise.resolve(rows), then: (r, e) => Promise.resolve(rows).then(r, e) };
            return chain;
        }),
        update: vi.fn(() => ({
            set: (v) => {
                calls.sets.push(v);
                return { where: vi.fn().mockResolvedValue(undefined) };
            },
        })),
    };
    return { tx, calls };
}

const stored = { id: 7, slug: 'hello-world', title: 'New title', tags: ['a'], is_published: true };

beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    // Sync return works whether the handler awaits the auth check or not.
    m.auth.mockReturnValue(null);
});

describe('PATCH /api/blogs/[slug]', () => {
    it('returns the auth error and touches nothing when unauthorized', async () => {
        m.auth.mockReturnValue(new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 }));
        const res = await PATCH(req({ title: 'x' }), params());
        expect(res.status).toBe(401);
        expect(m.db.transaction).not.toHaveBeenCalled();
        expect(m.revalidate).not.toHaveBeenCalled();
    });

    it('returns 400 for malformed JSON', async () => {
        const res = await PATCH(req(null, { raw: '{nope' }), params());
        expect(res.status).toBe(400);
        expect((await res.json()).error).toBe('Invalid JSON');
    });

    it('returns 400 with field errors for an invalid body', async () => {
        const res = await PATCH(req({ title: '', slug: 'Bad Slug' }), params());
        const json = await res.json();
        expect(res.status).toBe(400);
        expect(json.error).toBe('Validation failed');
        expect(json.errors.length).toBeGreaterThan(0);
        expect(m.db.transaction).not.toHaveBeenCalled();
    });

    it('returns 400 for an unsupported featured slot', async () => {
        const res = await PATCH(req({ featured_slot: 'nope' }), params());
        expect(res.status).toBe(400);
        expect((await res.json()).error).toMatch(/Invalid featured_slot/);
        expect(m.runFeatured).not.toHaveBeenCalled();
    });

    it('returns 404 when no blog has the slug', async () => {
        const { tx } = makeTx({ existing: [] });
        m.db.transaction.mockImplementation((fn) => fn(tx));
        const res = await PATCH(req({ title: 'New title' }), params('missing'));
        expect(res.status).toBe(404);
        expect((await res.json()).error).toBe('Blog not found');
        expect(tx.update).not.toHaveBeenCalled();
        expect(m.revalidate).not.toHaveBeenCalled();
    });

    it('updates only the sent fields, revalidates, and returns the saved blog', async () => {
        const { tx, calls } = makeTx({ existing: [{ id: 7 }], final: stored });
        m.db.transaction.mockImplementation((fn) => fn(tx));
        const res = await PATCH(req({ title: 'New title' }), params());
        expect(res.status).toBe(200);
        await expect(res.json()).resolves.toEqual(stored);
        expect(calls.sets).toHaveLength(1);
        expect(calls.sets[0].title).toBe('New title');
        expect(calls.sets[0]).not.toHaveProperty('slug');
        expect(m.revalidate).toHaveBeenCalledWith('hello-world', 'hello-world');
        expect(m.runFeatured).not.toHaveBeenCalled();
    });

    it('clears the slot from another post inside the featured-slot transaction', async () => {
        const { tx, calls } = makeTx({ existing: [{ id: 7 }], final: { ...stored, featured_slot: 'featured-main' } });
        m.runFeatured.mockImplementation((_db, fn) => fn(tx));
        const res = await PATCH(req({ featured_slot: 'featured-main' }), params());
        expect(res.status).toBe(200);
        expect(calls.sets[0]).toEqual({ featured_slot: null });
        expect(calls.sets[1].featured_slot).toBe('featured-main');
        expect(m.db.transaction).not.toHaveBeenCalled();
    });

    it('returns 409 when the new slug is already in use', async () => {
        m.db.transaction.mockRejectedValue(Object.assign(new Error('dup'), { code: '23505', constraint: 'blogs_slug_unique' }));
        const res = await PATCH(req({ slug: 'taken' }), params());
        expect(res.status).toBe(409);
        expect((await res.json()).error).toBe('Blog slug already in use');
    });

    it('returns 500 for any other database failure', async () => {
        m.db.transaction.mockRejectedValue(new Error('db down'));
        const res = await PATCH(req({ title: 'x' }), params());
        expect(res.status).toBe(500);
        expect((await res.json()).error).toBe('Failed to update blog');
    });
});

describe('DELETE /api/blogs/[slug]', () => {
    // Next answers 405 for a method a route does not export, so a post cannot be deleted here.
    it('exposes no DELETE handler', () => {
        expect(route.DELETE).toBeUndefined();
    });
});
