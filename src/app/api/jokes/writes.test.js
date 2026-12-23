import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
    revalidateTag: vi.fn(),
    requireAdminSession: vi.fn(),
    returning: vi.fn(),
    orderBy: vi.fn(),
}));

vi.mock('next/cache', () => ({ revalidateTag: m.revalidateTag, unstable_cache: (fn) => fn }));
vi.mock('@/lib/adminAuth', () => ({ requireAdminSession: m.requireAdminSession }));
vi.mock('@/lib/drizzle', () => {
    const write = () => {
        const chain = { values: () => chain, set: () => chain, where: () => chain, returning: m.returning };
        return chain;
    };
    const select = () => {
        const chain = {
            from: () => chain,
            where: () => chain,
            orderBy: (...args) => { m.orderBy(...args); return chain; },
            limit: () => chain,
            offset: async () => [],
            then: (resolve) => resolve([{ total: 0 }]),
        };
        return chain;
    };
    return { default: { insert: write, update: write, delete: write, select } };
});
vi.mock('@/lib/apiRequest', async (importOriginal) => ({
    ...(await importOriginal()),
    rateLimitByIp: async () => null,
}));

import { GET, POST } from './route.js';
import { PATCH, DELETE } from './[id]/route.js';

const send = (method, body) => new Request('https://example.test/api/jokes', {
    method,
    headers: { 'content-type': 'application/json' },
    body: body && JSON.stringify(body),
});
const params = { params: Promise.resolve({ id: '4' }) };
const joke = { setup: 's', punchline: 'p' };
const WRITES = [
    ['POST', () => POST(send('POST', joke)), 201],
    ['PATCH', () => PATCH(send('PATCH', joke), params), 200],
    ['DELETE', () => DELETE(send('DELETE'), params), 200],
];

beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    m.requireAdminSession.mockResolvedValue(null);
    m.returning.mockResolvedValue([{ id: 4, ...joke }]);
});

describe('joke writes purge the public lists', () => {
    it.each(WRITES)('%s drops the jokes tag after its write', async (_, run, status) => {
        expect((await run()).status).toBe(status);
        expect(m.revalidateTag).toHaveBeenCalledWith('jokes', { expire: 0 });
        expect(m.returning.mock.invocationCallOrder[0]).toBeLessThan(m.revalidateTag.mock.invocationCallOrder[0]);
    });

    it.each(WRITES)('%s is refused without an admin, and writes nothing', async (_, run) => {
        m.requireAdminSession.mockResolvedValue(new Response(null, { status: 401 }));
        expect((await run()).status).toBe(401);
        expect(m.returning).not.toHaveBeenCalled();
        expect(m.revalidateTag).not.toHaveBeenCalled();
    });

    it.each(WRITES)('%s still succeeds when the purge throws', async (_, run, status) => {
        m.revalidateTag.mockImplementation(() => { throw new Error('no store'); });
        expect((await run()).status).toBe(status);
    });

    it.each(WRITES)('%s purges nothing when the write fails', async (_, run) => {
        m.returning.mockRejectedValue(new Error('db down'));
        expect((await run()).status).toBe(500);
        expect(m.revalidateTag).not.toHaveBeenCalled();
    });

    it.each(WRITES.slice(1))('%s purges nothing for a joke that is not there', async (_, run) => {
        m.returning.mockResolvedValue([]);
        expect((await run()).status).toBe(404);
        expect(m.revalidateTag).not.toHaveBeenCalled();
    });
});

describe('GET /api/jokes list', () => {
    it('is never stored by a cache', async () => {
        const res = await GET(send('GET'));
        expect(res.headers.get('cache-control')).toBe('private, no-store');
    });

    it('breaks ties by id, so pages neither overlap nor skip rows', async () => {
        await GET(send('GET'));
        const order = m.orderBy.mock.calls[0];
        const last = order.at(-1).queryChunks.map((chunk) => chunk?.name ?? chunk?.value?.join('')).join('');
        expect(order).toHaveLength(5);
        expect(last).toContain('id');
        expect(last).toContain('desc');
    });
});
