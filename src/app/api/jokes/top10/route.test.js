import { beforeEach, describe, expect, it, vi } from 'vitest';

const requireAdminSession = vi.hoisted(() => vi.fn());
const tx = vi.hoisted(() => ({ execute: vi.fn(), update: vi.fn() }));
const dbMock = vi.hoisted(() => ({ select: vi.fn(), transaction: vi.fn() }));

vi.mock('@/lib/drizzle', () => ({ default: dbMock }));
vi.mock('@/lib/adminAuth', () => ({ requireAdminSession }));

import { PATCH } from './route.js';

const patch = (body) =>
    new Request('https://example.test/api/jokes/top10', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: typeof body === 'string' ? body : JSON.stringify(body),
    });

beforeEach(() => {
    vi.clearAllMocks();
    requireAdminSession.mockResolvedValue(null);
    const updateChain = { set: vi.fn(() => updateChain), where: vi.fn(async () => []) };
    tx.update.mockImplementation(() => updateChain);
    dbMock.transaction.mockImplementation(async (fn) => fn(tx));
    dbMock.select.mockImplementation(() => ({
        from: () => ({ where: async () => [{ id: 1 }, { id: 2 }] }),
    }));
});

describe('PATCH /api/jokes/top10', () => {
    it('saves a valid list in order', async () => {
        const res = await PATCH(patch({ jokeIds: [2, 1] }));
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ savedCount: 2, droppedCount: 0, savedIds: [2, 1] });
        expect(dbMock.transaction).toHaveBeenCalledTimes(1);
    });

    it('an explicit empty array still clears the list', async () => {
        const res = await PATCH(patch({ jokeIds: [] }));
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ savedCount: 0, droppedCount: 0, savedIds: [] });
        expect(dbMock.transaction).toHaveBeenCalledTimes(1);
    });

    it.each([
        ['a missing jokeIds', {}],
        ['a non-array jokeIds', { jokeIds: '1,2' }],
        ['a null jokeIds', { jokeIds: null }],
        ['a null body', null],
    ])('returns 400 and changes no rank for %s', async (_label, body) => {
        const res = await PATCH(patch(body));
        expect(res.status).toBe(400);
        expect((await res.json()).error).toMatch(/jokeIds/);
        expect(dbMock.transaction).not.toHaveBeenCalled();
    });

    it('rejects a non-numeric id without changing ranks', async () => {
        const res = await PATCH(patch({ jokeIds: ['abc'] }));
        expect(res.status).toBe(400);
        expect(dbMock.transaction).not.toHaveBeenCalled();
    });
});

describe('PATCH /api/jokes/top10 ids beyond the column', () => {
    it('answers not found without asking the database for them', async () => {
        const res = await PATCH(patch({ jokeIds: [1, 99999999999] }));
        expect(res.status).toBe(400);
        expect((await res.json()).error).toMatch(/not found/);
        expect(dbMock.select).not.toHaveBeenCalled();
        expect(dbMock.transaction).not.toHaveBeenCalled();
    });
});

describe('PATCH /api/jokes/top10 without an admin session', () => {
    it('answers the refusal and touches no rank', async () => {
        requireAdminSession.mockResolvedValue(new Response(null, { status: 401 }));
        const res = await PATCH(patch({ jokeIds: [2, 1] }));
        expect(res.status).toBe(401);
        expect(dbMock.select).not.toHaveBeenCalled();
        expect(dbMock.transaction).not.toHaveBeenCalled();
    });
});
