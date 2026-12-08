import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
    checkRateLimit: vi.fn(),
    peekRateLimit: vi.fn(),
    getClientIp: vi.fn(),
    log: vi.fn(),
}));
vi.mock('@/lib/rateLimit', () => ({
    checkRateLimit: m.checkRateLimit,
    peekRateLimit: m.peekRateLimit,
    getClientIp: m.getClientIp,
}));
vi.mock('@/lib/logger', () => ({ log: m.log }));

import { requireBlogApiAuth } from './blogApiAuth.js';

const SECRET = `fixture-${'x'.repeat(12)}`;
const CAPACITY = 5;
const SUPPLIED = `supplied-${'a'.repeat(8)}`;
const BEARER_VALUE = `bearer-${'b'.repeat(8)}`;

// An in-memory stand-in for the bucket table, keyed by address.
function fakeLimiter() {
    const counts = new Map();
    m.peekRateLimit.mockImplementation(async (key) =>
        (counts.get(key) || 0) >= CAPACITY ? { ok: false, retryAfter: 42 } : { ok: true });
    m.checkRateLimit.mockImplementation(async (key) => {
        counts.set(key, (counts.get(key) || 0) + 1);
        return { ok: true };
    });
    return counts;
}

const makeRequest = (headers = {}, url = 'https://byjc.dev/api/blogs') => ({
    url,
    headers: new Headers(headers),
});

beforeEach(() => {
    vi.clearAllMocks();
    process.env.BLOG_API_SECRET = SECRET;
    m.getClientIp.mockImplementation((req) => req.headers.get('x-test-ip') || '203.0.113.1');
});
afterEach(() => { delete process.env.BLOG_API_SECRET; });

describe('requireBlogApiAuth', () => {
    it('keeps the unconfigured-secret 500 and does not count it', async () => {
        delete process.env.BLOG_API_SECRET;
        const res = await requireBlogApiAuth(makeRequest({ 'x-blog-secret': 'x' }));
        expect(res.status).toBe(500);
        expect(m.peekRateLimit).not.toHaveBeenCalled();
        expect(m.checkRateLimit).not.toHaveBeenCalled();
    });

    it('accepts the header and the Bearer form without consuming a token', async () => {
        const counts = fakeLimiter();
        expect(await requireBlogApiAuth(makeRequest({ 'x-blog-secret': SECRET }))).toBeNull();
        expect(await requireBlogApiAuth(makeRequest({ authorization: `Bearer ${SECRET}` }))).toBeNull();
        expect(m.checkRateLimit).not.toHaveBeenCalled();
        expect(counts.size).toBe(0);
    });

    it('returns 401 for wrong secrets up to the limit, then 429 with Retry-After', async () => {
        fakeLimiter();
        for (let i = 0; i < CAPACITY; i++) {
            const res = await requireBlogApiAuth(makeRequest({ 'x-blog-secret': `wrong-${i}` }));
            expect(res.status).toBe(401);
        }
        const limited = await requireBlogApiAuth(makeRequest({ 'x-blog-secret': 'wrong-again' }));
        expect(limited.status).toBe(429);
        expect(limited.headers.get('Retry-After')).toBe('42');
        expect(m.checkRateLimit).toHaveBeenLastCalledWith('blogsecret:203.0.113.1', { capacity: 5, refillPerSec: 1 / 30 });
    });

    it('answers 429 to the correct secret from a limited address', async () => {
        fakeLimiter();
        for (let i = 0; i < CAPACITY; i++) await requireBlogApiAuth(makeRequest({ 'x-blog-secret': 'nope' }));
        const res = await requireBlogApiAuth(makeRequest({ 'x-blog-secret': SECRET }));
        expect(res.status).toBe(429);
    });

    it('still accepts the correct secret from another address', async () => {
        fakeLimiter();
        for (let i = 0; i < CAPACITY; i++) await requireBlogApiAuth(makeRequest({ 'x-blog-secret': 'nope' }));
        const res = await requireBlogApiAuth(makeRequest({ 'x-blog-secret': SECRET, 'x-test-ip': '198.51.100.9' }));
        expect(res).toBeNull();
    });

    it('counts a missing secret as a failure', async () => {
        fakeLimiter();
        const res = await requireBlogApiAuth(makeRequest());
        expect(res.status).toBe(401);
        expect(m.checkRateLimit).toHaveBeenCalledOnce();
    });

    it('accepts the correct secret and gives 401 for a wrong one when the limiter throws', async () => {
        m.peekRateLimit.mockRejectedValue(new Error('db down'));
        m.checkRateLimit.mockRejectedValue(new Error('db down'));
        expect(await requireBlogApiAuth(makeRequest({ 'x-blog-secret': SECRET }))).toBeNull();
        const res = await requireBlogApiAuth(makeRequest({ 'x-blog-secret': 'wrong' }));
        expect(res.status).toBe(401);
    });

    it('survives a failing consume and a failing address lookup', async () => {
        m.peekRateLimit.mockResolvedValue({ ok: true });
        m.checkRateLimit.mockRejectedValue(new Error('table missing'));
        expect((await requireBlogApiAuth(makeRequest({ 'x-blog-secret': 'wrong' }))).status).toBe(401);

        m.getClientIp.mockImplementation(() => { throw new Error('no trusted proxy'); });
        expect(await requireBlogApiAuth(makeRequest({ 'x-blog-secret': SECRET }))).toBeNull();
        expect((await requireBlogApiAuth(makeRequest({ 'x-blog-secret': 'wrong' }))).status).toBe(401);
        expect(m.peekRateLimit).toHaveBeenCalledTimes(1);
    });
});

describe('rejection logging', () => {
    it('logs address, path, source and reason without the supplied secret', async () => {
        fakeLimiter();
        await requireBlogApiAuth(makeRequest({ 'x-blog-secret': SUPPLIED }, 'https://byjc.dev/api/blogs/a-post?x=1'));
        await requireBlogApiAuth(makeRequest({ authorization: `Bearer ${BEARER_VALUE}` }));
        await requireBlogApiAuth(makeRequest());

        const calls = m.log.mock.calls;
        expect(calls).toHaveLength(3);
        expect(calls[0][2]).toMatchObject({ address: '203.0.113.1', path: '/api/blogs/a-post', source: 'header', reason: 'wrong' });
        expect(calls[1][2]).toMatchObject({ source: 'bearer', reason: 'wrong' });
        expect(calls[2][2]).toMatchObject({ source: 'none', reason: 'missing' });
        const dump = JSON.stringify(calls);
        expect(dump).not.toContain(SUPPLIED);
        expect(dump).not.toContain(BEARER_VALUE);
        expect(dump).not.toContain('Bearer');
    });
});

describe('burst and visibility', () => {
    it('answers 429 when a wrong secret passed the peek but the consume reports the bucket over the limit', async () => {
        m.peekRateLimit.mockResolvedValue({ ok: true });
        m.checkRateLimit.mockResolvedValue({ ok: false, retryAfter: 17 });
        const res = await requireBlogApiAuth(makeRequest({ 'x-blog-secret': 'wrong' }));
        expect(res.status).toBe(429);
        expect(res.headers.get('Retry-After')).toBe('17');
    });

    it('never consumes for a correct secret even when the bucket would deny', async () => {
        m.peekRateLimit.mockResolvedValue({ ok: true });
        m.checkRateLimit.mockResolvedValue({ ok: false, retryAfter: 17 });
        expect(await requireBlogApiAuth(makeRequest({ 'x-blog-secret': SECRET }))).toBeNull();
        expect(m.checkRateLimit).not.toHaveBeenCalled();
    });

    it('logs a limited address without the supplied value', async () => {
        m.peekRateLimit.mockResolvedValue({ ok: false, retryAfter: 9 });
        await requireBlogApiAuth(makeRequest({ 'x-blog-secret': SUPPLIED }));
        expect(m.log).toHaveBeenCalledWith('warn', 'blog_api.secret_rejected', expect.objectContaining({
            address: '203.0.113.1', source: 'header', reason: 'limited',
        }));
        expect(JSON.stringify(m.log.mock.calls)).not.toContain(SUPPLIED);
    });

    it('logs a warning when the address cannot be determined', async () => {
        m.getClientIp.mockImplementation(() => { throw new Error('no trusted proxy'); });
        expect(await requireBlogApiAuth(makeRequest({ 'x-blog-secret': SECRET }))).toBeNull();
        expect(m.log).toHaveBeenCalledWith('warn', 'blog_api.address_unavailable', expect.any(Object));
    });

    it('logs a warning when the peek or the consume fails', async () => {
        m.peekRateLimit.mockRejectedValue(new Error('db down'));
        m.checkRateLimit.mockRejectedValue(new Error('db down'));
        await requireBlogApiAuth(makeRequest({ 'x-blog-secret': 'wrong' }));
        const events = m.log.mock.calls.map((c) => c[1]);
        expect(events.filter((e) => e === 'blog_api.limiter_unavailable')).toHaveLength(2);
    });
});
