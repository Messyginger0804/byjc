import { beforeEach, describe, expect, it, vi } from 'vitest';

const requireAdminSession = vi.hoisted(() => vi.fn());
const dbMock = vi.hoisted(() => ({ update: vi.fn() }));

vi.mock('@/lib/drizzle', () => ({ default: dbMock }));
vi.mock('@/lib/adminAuth', () => ({ requireAdminSession }));

import { PATCH } from './route.js';

const call = (id) =>
    PATCH(new Request(`https://example.test/api/jokes/${id}/star`, { method: 'PATCH' }), {
        params: Promise.resolve({ id }),
    });

const mockReturning = (impl) => {
    const chain = { set: vi.fn(() => chain), where: vi.fn(() => chain), returning: vi.fn(impl) };
    dbMock.update.mockImplementation(() => chain);
    return chain;
};

beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    requireAdminSession.mockResolvedValue(null);
});

describe('PATCH /api/jokes/[id]/star', () => {
    it('toggles a valid joke', async () => {
        mockReturning(async () => [{ id: 4, jc_starred: true }]);
        const res = await call('4');
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ id: 4, jc_starred: true });
    });

    it('returns 404 for an unknown joke', async () => {
        mockReturning(async () => []);
        expect((await call('9')).status).toBe(404);
    });

    it.each(['abc', '0', '-2', ''])('returns 400 for the id %j without touching the database', async (id) => {
        const res = await call(id);
        expect(res.status).toBe(400);
        expect(await res.json()).toEqual({ error: 'Invalid joke ID' });
        expect(dbMock.update).not.toHaveBeenCalled();
    });

    it('returns the standard error body for an unexpected failure', async () => {
        mockReturning(async () => {
            throw new Error('connection lost');
        });
        const res = await call('4');
        expect(res.status).toBe(500);
        expect(await res.json()).toEqual({ error: 'Failed to update joke' });
    });
});
