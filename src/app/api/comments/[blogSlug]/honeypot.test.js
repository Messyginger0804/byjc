import { beforeEach, describe, expect, it, vi } from 'vitest';

const transaction = vi.hoisted(() => vi.fn());
const checkRateLimit = vi.hoisted(() => vi.fn());

vi.mock('../../../../../db/schema.js', () => ({ blogs: {}, comments: {} }));
vi.mock('@/lib/schemas', async () => import('../../../../lib/schemas.js'));
vi.mock('@/lib/rateLimit', () => {
    class TrustedClientIpError extends Error {}
    return { checkRateLimit, getClientIp: () => '203.0.113.10', TrustedClientIpError };
});
vi.mock('drizzle-orm', () => ({
    eq: () => ({}), gt: () => ({}), lte: () => ({}), and: () => ({}), desc: () => ({}),
    sql: () => ({}),
}));
vi.mock('@/lib/drizzle', () => ({ default: { transaction, select: vi.fn() } }));

import { POST } from './route.js';

const context = { params: Promise.resolve({ blogSlug: 'a-post' }) };
const post = (body) => POST(new Request('https://example.test/api/comments/a-post', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
}), context);

const created = { id: 41, name: 'Alice', body: 'Hello', created_at: new Date('2026-01-01T00:00:00Z') };

beforeEach(() => {
    vi.clearAllMocks();
    checkRateLimit.mockResolvedValue({ ok: true });
    transaction.mockResolvedValue({ kind: 'created', comment: created });
});

describe('comment honeypot', () => {
    it.each([
        ['text', 'http://spam.example'],
        ['whitespace only', '   '],
    ])('stores nothing and answers like a created comment when the honeypot holds %s', async (_label, value) => {
        const res = await post({ name: 'Bot', body: 'Buy now', hp_field: value });
        expect(res.status).toBe(201);
        expect(transaction).not.toHaveBeenCalled();
        const data = await res.json();
        expect(Object.keys(data).sort()).toEqual(['body', 'created_at', 'id', 'name']);
        expect(data).toMatchObject({ name: 'Bot', body: 'Buy now' });
        expect(Number.isNaN(Date.parse(data.created_at))).toBe(false);
        const second = await (await post({ name: 'Bot', body: 'Buy now', hp_field: value })).json();
        expect(second.id).not.toBe(data.id);
    });

    it.each([
        ['empty', ''],
        ['absent', undefined],
    ])('inserts as before when the honeypot is %s', async (_label, value) => {
        const res = await post({ name: 'Alice', body: 'Hello', hp_field: value });
        expect(res.status).toBe(201);
        expect(transaction).toHaveBeenCalledOnce();
        expect((await res.json()).id).toBe(41);
    });

    it('still rate limits before looking at the honeypot', async () => {
        checkRateLimit.mockResolvedValue({ ok: false, retryAfter: 9 });
        const res = await post({ name: 'Bot', body: 'x', hp_field: 'filled' });
        expect(res.status).toBe(429);
    });

    it('still validates before looking at the honeypot', async () => {
        const res = await post({ name: '', body: '', hp_field: 'filled' });
        expect(res.status).toBe(400);
    });
});
