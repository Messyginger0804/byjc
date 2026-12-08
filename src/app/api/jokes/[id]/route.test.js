import { beforeEach, describe, expect, it, vi } from 'vitest';

const requireAdminSession = vi.hoisted(() => vi.fn());
const dbMock = vi.hoisted(() => ({ update: vi.fn() }));

vi.mock('@/lib/drizzle', () => ({ default: dbMock }));
vi.mock('@/lib/adminAuth', () => ({ requireAdminSession }));

import { PATCH } from './route.js';

const call = (body, id = '4') =>
    PATCH(
        new Request(`https://example.test/api/jokes/${id}`, {
            method: 'PATCH',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
        }),
        { params: Promise.resolve({ id }) }
    );

beforeEach(() => {
    vi.clearAllMocks();
    requireAdminSession.mockResolvedValue(null);
    const chain = {
        set: vi.fn(() => chain),
        where: vi.fn(() => chain),
        returning: vi.fn(async () => [{ id: 4, setup: 's', punchline: 'p' }]),
    };
    dbMock.update.mockImplementation(() => chain);
});

describe('PATCH /api/jokes/[id]', () => {
    it('saves a valid edit', async () => {
        const res = await call({ setup: ' s ', punchline: ' p ' });
        expect(res.status).toBe(200);
        expect(dbMock.update).toHaveBeenCalledTimes(1);
    });

    it('accepts the same maximum lengths as creating a joke', async () => {
        const res = await call({ setup: 'a'.repeat(500), punchline: 'b'.repeat(1000) });
        expect(res.status).toBe(200);
    });

    it.each([
        ['a null body', null],
        ['a missing setup', { punchline: 'p' }],
        ['a null setup', { setup: null, punchline: 'p' }],
        ['an empty punchline', { setup: 's', punchline: '' }],
        ['a non-string setup', { setup: 42, punchline: 'p' }],
        ['a non-string punchline', { setup: 's', punchline: ['p'] }],
        ['a setup over 500 characters', { setup: 'a'.repeat(501), punchline: 'p' }],
        ['a punchline over 1000 characters', { setup: 's', punchline: 'b'.repeat(1001) }],
    ])('returns 400 for %s and writes nothing', async (_label, body) => {
        const res = await call(body);
        expect(res.status).toBe(400);
        expect(dbMock.update).not.toHaveBeenCalled();
    });
});
