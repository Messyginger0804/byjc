import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { checkRateLimit, getClientIp, fetchMock, log } = vi.hoisted(() => ({
    checkRateLimit: vi.fn(),
    getClientIp: vi.fn(),
    fetchMock: vi.fn(),
    log: vi.fn(),
}));
vi.mock('@/lib/rateLimit', () => ({
    checkRateLimit, getClientIp, TrustedClientIpError: class extends Error {},
}));
vi.mock('@/lib/logger', () => ({ log }));
import { POST } from './route';

const fields = { name: ' JC ', contact: '555-123-4567', message: '<script>Hello</script>' };
function request(body = fields, headers = {}) {
    return new Request('https://byjc.dev/api/contact', {
        method: 'POST',
        headers: { host: 'byjc.dev', origin: 'https://byjc.dev', 'content-type': 'application/json', ...headers },
        body: typeof body === 'string' ? body : JSON.stringify(body),
    });
}

beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('RESEND_API_KEY', 'test-private-key');
    vi.stubEnv('CONTACT_EMAIL_FROM', 'Website <contact@send.byjc.dev>');
    vi.stubEnv('CONTACT_EMAIL_TO', 'owner@example.test');
    vi.stubEnv('VERCEL_ENV', 'production');
    vi.stubEnv('VERCEL', '1');
    vi.stubGlobal('fetch', fetchMock);
    checkRateLimit.mockResolvedValue({ ok: true });
    getClientIp.mockReturnValue('203.0.113.10');
    fetchMock.mockResolvedValue(Response.json({ id: 'email-123' }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('POST /api/contact', () => {
    it('sends bounded plain text to the configured recipient, never user-supplied headers', async () => {
        const response = await POST(request({ ...fields, to: 'attacker@example.test', from: 'spoof@example.test' }));
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ ok: true });
        expect(fetchMock).toHaveBeenCalledWith('https://api.resend.com/emails', expect.objectContaining({
            method: 'POST',
            headers: { Authorization: 'Bearer test-private-key', 'Content-Type': 'application/json' },
            body: JSON.stringify({
                from: 'Website <contact@send.byjc.dev>', to: ['owner@example.test'],
                subject: 'New message from byjc.dev',
                text: 'Name: JC\nContact: 555-123-4567\n\n<script>Hello</script>',
            }),
            signal: expect.any(AbortSignal),
            cache: 'no-store',
        }));
        expect(checkRateLimit).toHaveBeenCalledWith('contact:203.0.113.10', {
            capacity: 3, refillPerSec: 3 / 600, failOpenOnMissingTable: false,
        });
    });

    it('accepts email contact details as well as phone numbers', async () => {
        expect((await POST(request({ ...fields, contact: 'person@example.test' }))).status).toBe(200);
    });

    it('accepts the browser host when Next reconstructs an internal request URL', async () => {
        const req = new Request('http://0.0.0.0:3000/api/contact', {
            method: 'POST',
            headers: { host: 'byjc.dev', origin: 'https://byjc.dev', 'content-type': 'application/json' },
            body: JSON.stringify(fields),
        });
        expect((await POST(req)).status).toBe(200);
    });

    it('does not trust a spoofed forwarded host', async () => {
        expect((await POST(request(fields, {
            origin: 'https://evil.example', 'x-forwarded-host': 'evil.example',
        }))).status).toBe(403);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('does not send on Vercel when the deployment environment is unknown', async () => {
        vi.stubEnv('VERCEL_ENV', '');
        expect((await POST(request())).status).toBe(503);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it.each([undefined, '0'])('succeeds with valid configuration when VERCEL=%s and VERCEL_ENV is absent', async (vercel) => {
        vi.stubEnv('VERCEL', vercel);
        vi.stubEnv('VERCEL_ENV', undefined);
        const response = await POST(request());
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ ok: true });
        expect(fetchMock).toHaveBeenCalledOnce();
    });

    it.each([undefined, '0'])('fails closed for a preview deployment when VERCEL=%s', async (vercel) => {
        vi.stubEnv('VERCEL', vercel);
        vi.stubEnv('VERCEL_ENV', 'preview');
        expect((await POST(request())).status).toBe(503);
        expect(checkRateLimit).not.toHaveBeenCalled();
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it.each(['https://evil.example', 'null', ''])('rejects an untrusted origin: %s', async (origin) => {
        expect((await POST(request(fields, { origin }))).status).toBe(403);
        expect(fetchMock).not.toHaveBeenCalled();
        expect(checkRateLimit).not.toHaveBeenCalled();
    });

    it('rejects non-JSON submissions', async () => {
        expect((await POST(request(fields, { 'content-type': 'text/plain' }))).status).toBe(415);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it.each(['RESEND_API_KEY', 'CONTACT_EMAIL_FROM', 'CONTACT_EMAIL_TO'])('fails closed without %s', async (key) => {
        vi.stubEnv(key, '');
        expect((await POST(request())).status).toBe(503);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('does not send from preview deployments', async () => {
        vi.stubEnv('VERCEL_ENV', 'preview');
        expect((await POST(request())).status).toBe(503);
        expect(checkRateLimit).not.toHaveBeenCalled();
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('returns Retry-After for rate-limited submissions', async () => {
        checkRateLimit.mockResolvedValue({ ok: false, retryAfter: 600 });
        const response = await POST(request());
        expect(response.status).toBe(429);
        expect(response.headers.get('Retry-After')).toBe('600');
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it.each(['missing table', 'database unavailable'])('does not send when the limiter fails: %s', async (message) => {
        checkRateLimit.mockRejectedValue(new Error(message));
        expect((await POST(request())).status).toBe(503);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('does not send when trusted client identity is unavailable', async () => {
        getClientIp.mockImplementationOnce(() => { throw new Error('untrusted'); });
        expect((await POST(request())).status).toBe(503);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it.each([null, [], {}, { ...fields, name: ' ' }, { ...fields, contact: 123 },
        { ...fields, message: 'x'.repeat(5001) }, { ...fields, name: 'x'.repeat(81) },
        { ...fields, contact: 'x'.repeat(255) }, '{broken'])('rejects malformed input %#', async (body) => {
        expect((await POST(request(body))).status).toBe(400);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('bounds a body even without Content-Length', async () => {
        expect((await POST(request({ ...fields, message: 'x'.repeat(33000) }))).status).toBe(413);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('rejects an empty body', async () => {
        const req = new Request('https://byjc.dev/api/contact', {
            method: 'POST', headers: { host: 'byjc.dev', origin: 'https://byjc.dev', 'content-type': 'application/json' },
        });
        expect((await POST(req)).status).toBe(400);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it.each(['spam', ' ', false, {}])('silently discards filled honeypots %#', async (hp_field) => {
        const response = await POST(request({ ...fields, hp_field }));
        expect(await response.json()).toEqual({ ok: true });
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it.each([null, ''])('allows empty honeypots %#', async (hp_field) => {
        expect((await POST(request({ ...fields, hp_field }))).status).toBe(200);
        expect(fetchMock).toHaveBeenCalledOnce();
    });

    it('does not disclose provider error bodies', async () => {
        fetchMock.mockResolvedValue(Response.json({ message: 'sensitive provider details' }, { status: 422 }));
        const response = await POST(request());
        expect(response.status).toBe(502);
        expect(await response.text()).not.toContain('sensitive');
        expect(log).toHaveBeenCalledWith('error', 'contact.send_failed', { status: 422 });
    });

    it('handles provider network failures without leaking details', async () => {
        fetchMock.mockRejectedValue(new Error('private details'));
        const response = await POST(request());
        expect(response.status).toBe(503);
        expect(await response.text()).not.toContain('private');
        expect(log).toHaveBeenCalledWith('error', 'contact.unavailable');
    });

    it.each([{}, { id: null }, { id: '' }])('does not claim success without an email id %#', async (body) => {
        fetchMock.mockResolvedValue(Response.json(body));
        expect((await POST(request())).status).toBe(502);
    });
});
