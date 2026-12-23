import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ deleted: [], deleteIds: [] }));
const del = vi.hoisted(() => vi.fn());
const requireAdminSession = vi.hoisted(() => vi.fn());

vi.mock('../../../../../../db/schema.js', () => ({ comments: { id: 'comments.id', blog_id: 'comments.blog_id' } }));
vi.mock('drizzle-orm', () => ({ eq: (left, right) => ({ op: 'eq', left, right }) }));
vi.mock('@/lib/drizzle', () => ({ default: { delete: del } }));
vi.mock('@/lib/adminAuth', () => ({ requireAdminSession }));

const revalidateTag = vi.hoisted(() => vi.fn());
vi.mock('next/cache', async (original) => ({ ...await original(), revalidateTag }));

import { NextResponse } from 'next/server';
import { DELETE } from './route.js';

const call = (id) => DELETE(new Request(`https://example.test/api/admin/comments/${id}`, { method: 'DELETE' }), { params: Promise.resolve({ id }) });

beforeEach(() => {
    vi.clearAllMocks();
    state.deleted = [{ id: 12, blog_id: 7 }];
    state.deleteIds = [];
    requireAdminSession.mockResolvedValue(null);
    del.mockImplementation(() => ({
        where: (predicate) => {
            state.deleteIds.push(predicate.right);
            return { returning: async (columns) => { state.returned = columns; return state.deleted; } };
        },
    }));
});

describe('admin comment DELETE', () => {
    it('returns 401 and never touches the database without a valid session', async () => {
        requireAdminSession.mockResolvedValue(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }));
        const res = await call('12');
        expect(res.status).toBe(401);
        expect(del).not.toHaveBeenCalled();
    });

    it.each(['12abc', '0', '-1', '1.5', '', ' 7', '1e3'])('rejects the id %j with 400 and no delete', async (id) => {
        const res = await call(id);
        expect(res.status).toBe(400);
        expect(del).not.toHaveBeenCalled();
    });

    it('returns 404 when the comment does not exist', async () => {
        state.deleted = [];
        const res = await call('999');
        expect(res.status).toBe(404);
        expect(state.deleteIds).toEqual([999]);
    });

    it('deletes the comment as an admin', async () => {
        const res = await call('12');
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ success: true });
        expect(state.deleteIds).toEqual([12]);
    });

    it('drops the stored page of the post the comment was on', async () => {
        await call('12');
        expect(state.returned).toEqual({ id: 'comments.id', blog_id: 'comments.blog_id' });
        expect(revalidateTag.mock.calls).toEqual([['comments:7', { expire: 0 }]]);
    });

    it('still reports success when the page cannot be dropped: the row is gone, and a retry would get 404', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        revalidateTag.mockImplementationOnce(() => { throw new Error('cache away'); });
        const res = await call('12');
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ success: true });
        expect(revalidateTag).toHaveBeenCalled();
    });

    it('drops nothing when nothing was deleted', async () => {
        state.deleted = [];
        await call('999');
        expect(revalidateTag).not.toHaveBeenCalled();
    });

    it('returns 500 when the database fails', async () => {
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
        del.mockImplementation(() => { throw new Error('boom'); });
        const res = await call('12');
        expect(res.status).toBe(500);
        spy.mockRestore();
    });
});
