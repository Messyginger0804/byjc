import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ rows: [], orderings: [], limit: null, offset: null, joins: 0, wheres: 0 }));
const select = vi.hoisted(() => vi.fn());
const requireAdminSession = vi.hoisted(() => vi.fn());

vi.mock('../../../../../db/schema.js', () => ({
    blogs: { id: 'blogs.id', title: 'blogs.title', slug: 'blogs.slug' },
    comments: { id: 'comments.id', blog_id: 'comments.blog_id', name: 'comments.name', body: 'comments.body', created_at: 'comments.created_at' },
}));
vi.mock('drizzle-orm', () => ({
    eq: (left, right) => ({ op: 'eq', left, right }),
    desc: (column) => ({ op: 'desc', column }),
}));
vi.mock('@/lib/drizzle', () => ({ default: { select } }));
vi.mock('@/lib/adminAuth', () => ({ requireAdminSession }));

import { NextResponse } from 'next/server';
import { GET } from './route.js';

const get = (query = '') => GET(new Request(`https://example.test/api/admin/comments${query}`));

beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(state, { rows: [{ id: 2 }, { id: 1 }], orderings: [], limit: null, offset: null, joins: 0, wheres: 0 });
    requireAdminSession.mockResolvedValue(null);
    select.mockImplementation(() => ({
        from: () => ({
            innerJoin: (_table, on) => {
                state.joins += 1;
                state.on = on;
                return {
                    orderBy: (...ordering) => {
                        state.orderings = ordering;
                        return {
                            limit: (limit) => {
                                state.limit = limit;
                                return { offset: async (offset) => { state.offset = offset; return state.rows; } };
                            },
                        };
                    },
                };
            },
        }),
    }));
});

describe('admin comments GET', () => {
    it('returns 401 without a session and never queries', async () => {
        requireAdminSession.mockResolvedValue(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }));
        const res = await get();
        expect(res.status).toBe(401);
        expect(select).not.toHaveBeenCalled();
    });

    it('lists every comment newest first, joined to its post, with default paging', async () => {
        const res = await get();
        expect(res.status).toBe(200);
        expect(res.headers.get('cache-control')).toBe('private, no-store');
        expect(await res.json()).toEqual({ data: [{ id: 2 }, { id: 1 }], hasMore: false });
        expect(state.joins).toBe(1);
        expect(state.on).toEqual({ op: 'eq', left: 'comments.blog_id', right: 'blogs.id' });
        expect(state.orderings).toEqual([
            { op: 'desc', column: 'comments.created_at' },
            { op: 'desc', column: 'comments.id' },
        ]);
        expect(state.limit).toBe(51);
        expect(state.offset).toBe(0);
    });

    it('applies limit and offset and reports whether more rows exist', async () => {
        state.rows = [{ id: 5 }, { id: 4 }, { id: 3 }];
        const res = await get('?limit=2&offset=4');
        expect(await res.json()).toEqual({ data: [{ id: 5 }, { id: 4 }], hasMore: true });
        expect(state.limit).toBe(3);
        expect(state.offset).toBe(4);
    });

    it.each(['limit=abc', 'limit=0', 'limit=-3', 'limit=101', 'limit=5x', 'offset=-1', 'offset=x', 'offset=1.5'])('rejects %s with 400', async (query) => {
        const res = await get(`?${query}`);
        expect(res.status).toBe(400);
        expect(select).not.toHaveBeenCalled();
    });

    it('returns 500 when the database fails', async () => {
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
        select.mockImplementation(() => { throw new Error('boom'); });
        const res = await get();
        expect(res.status).toBe(500);
        spy.mockRestore();
    });
});
