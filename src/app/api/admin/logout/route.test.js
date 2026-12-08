import { describe, expect, it } from 'vitest';
import { POST } from './route.js';

describe('POST /api/admin/logout', () => {
    it('answers success and expires the admin cookie', async () => {
        const res = await POST();
        expect(res.status).toBe(200);
        await expect(res.json()).resolves.toEqual({ success: true });
        const cookie = res.headers.get('set-cookie');
        expect(cookie).toMatch(/Max-Age=0/i);
        expect(cookie).toMatch(/HttpOnly/i);
        expect(cookie).toMatch(/Path=\//);
    });

    it('does not set a usable token value on the cookie', async () => {
        const res = await POST();
        const [pair] = res.headers.get('set-cookie').split(';');
        expect(pair.split('=')[1]).toBe('');
    });
});
