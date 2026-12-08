import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const requireAdminSession = vi.hoisted(() => vi.fn());
const selectChain = vi.hoisted(() => {
    const chain = {};
    chain.from = vi.fn(() => chain);
    chain.where = vi.fn(() => chain);
    chain.orderBy = vi.fn(() => chain);
    chain.limit = vi.fn(() => chain);
    chain.offset = vi.fn(async () => [{ id: 1, setup: 's', punchline: 'p' }]);
    chain.then = (resolve) => resolve([{ total: 1 }]);
    return chain;
});

vi.mock('@/lib/drizzle', () => ({ default: { select: vi.fn(() => selectChain) } }));
vi.mock('@/lib/adminAuth', () => ({ requireAdminSession }));
const limiter = vi.hoisted(() => ({ peek: vi.fn(), check: vi.fn() }));
vi.mock('@/lib/rateLimit', async (importOriginal) => ({
    ...(await importOriginal()),
    peekRateLimit: limiter.peek,
    checkRateLimit: limiter.check,
}));

import { NextResponse } from 'next/server';
import { GET } from './route.js';

const get = (headers = {}) => new Request('https://example.test/api/jokes?page=1&limit=200', { headers });

beforeEach(() => {
    vi.clearAllMocks();
    process.env.BLOG_API_SECRET = 'test-secret';
    limiter.peek.mockResolvedValue({ ok: true });
    limiter.check.mockResolvedValue({ ok: true });
    requireAdminSession.mockResolvedValue(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }));
});

describe('jokes GET auth', () => {
    it('lets the API secret list jokes without an admin session', async () => {
        const res = await GET(get({ 'x-blog-secret': 'test-secret' }));
        expect(res.status).toBe(200);
        expect(requireAdminSession).not.toHaveBeenCalled();
        const body = await res.json();
        expect(body.data).toHaveLength(1);
        expect(body.meta).toMatchObject({ page: 1, limit: 200, total: 1, pages: 1 });
    });

    it('rejects a wrong secret and falls back to the admin session check', async () => {
        const res = await GET(get({ 'x-blog-secret': 'nope' }));
        expect(res.status).toBe(401);
        expect(requireAdminSession).toHaveBeenCalled();
    });
});

describe('jokes GET secret throttling', () => {
    const ipGet = (headers, ip) => get({ ...headers, 'x-vercel-forwarded-for': ip });
    beforeEach(() => { vi.stubEnv('VERCEL', '1'); });
    afterEach(() => { vi.unstubAllEnvs(); });

    it('does not touch the limiter when no secret is sent', async () => {
        const res = await GET(ipGet({}, '203.0.113.1'));
        expect(res.status).toBe(401);
        expect(requireAdminSession).toHaveBeenCalled();
        expect(limiter.peek).not.toHaveBeenCalled();
        expect(limiter.check).not.toHaveBeenCalled();
    });

    it('counts a wrong secret as a failed attempt', async () => {
        await GET(ipGet({ 'x-blog-secret': 'nope' }, '203.0.113.1'));
        expect(limiter.check).toHaveBeenCalledWith('blogsecret:203.0.113.1', expect.any(Object));
    });

    it('does not give the privileged response to a limited address with the correct secret', async () => {
        limiter.peek.mockResolvedValue({ ok: false, retryAfter: 30 });
        const res = await GET(ipGet({ 'x-blog-secret': 'test-secret' }, '203.0.113.1'));
        expect(res.status).toBe(401);
        expect(requireAdminSession).toHaveBeenCalled();
    });

    it('gives the privileged response to the correct secret from another address', async () => {
        limiter.peek.mockImplementation(async (key) => (key.endsWith('203.0.113.1') ? { ok: false, retryAfter: 30 } : { ok: true }));
        const res = await GET(ipGet({ 'x-blog-secret': 'test-secret' }, '198.51.100.7'));
        expect(res.status).toBe(200);
        expect(limiter.check).not.toHaveBeenCalled();
    });
});
