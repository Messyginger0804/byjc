import { beforeEach, describe, expect, it, vi } from 'vitest';

const rows = vi.hoisted(() => ({ value: [] }));
const chain = vi.hoisted(() => {
    const c = {};
    c.select = vi.fn(() => c);
    c.from = vi.fn(() => c);
    c.where = vi.fn(() => c);
    c.orderBy = vi.fn(async () => rows.value);
    return c;
});

vi.mock('@/lib/drizzle', () => ({ default: chain }));
vi.mock('next/cache', () => ({ unstable_cache: (fn) => fn }));

import sitemap from '@/app/sitemap.js';
import siteMetadata from '@/utils/metaData';

describe('sitemap route', () => {
    beforeEach(() => {
        rows.value = [];
        chain.orderBy.mockClear();
        chain.orderBy.mockImplementation(async () => rows.value);
    });

    it('lists the home page, public static pages and published posts on the canonical host', async () => {
        rows.value = [
            { slug: 'a', updated_at: '2026-02-01T00:00:00Z', published_at: '2026-01-01T00:00:00Z' },
            { slug: 'b', updated_at: null, published_at: '2026-01-05T00:00:00Z' },
        ];

        const entries = await sitemap();
        const urls = entries.map((e) => e.url);
        const host = siteMetadata.siteUrl;

        expect(urls).toEqual(expect.arrayContaining([
            host,
            `${host}/about`,
            `${host}/blogs`,
            `${host}/contact`,
            `${host}/jokes`,
            `${host}/portfolio`,
            `${host}/privacy-policy`,
            `${host}/blogs/a`,
            `${host}/blogs/b`,
        ]));
        expect(entries.find((e) => e.url === `${host}/blogs/a`).lastModified).toEqual(new Date('2026-02-01T00:00:00Z'));
        expect(entries.find((e) => e.url === `${host}/blogs/b`).lastModified).toEqual(new Date('2026-01-05T00:00:00Z'));
    });

    it('does not list /resume, /admin, /api or the web manifest', async () => {
        rows.value = [{ slug: 'a', updated_at: null, published_at: '2026-01-05T00:00:00Z' }];

        const urls = (await sitemap()).map((e) => e.url);

        for (const url of urls) {
            expect(url).not.toMatch(/\/(resume|admin|api)(\/|$)/);
            expect(url).not.toMatch(/manifest/);
        }
    });

    it('still lists the static pages when there are no posts', async () => {
        const urls = (await sitemap()).map((e) => e.url);
        expect(urls).toContain(siteMetadata.siteUrl);
        expect(urls.some((u) => u.includes('/blogs/'))).toBe(false);
    });

    it('rejects when the post query fails so a postless sitemap is never produced or cached', async () => {
        chain.orderBy.mockRejectedValueOnce(new Error('db down'));
        await expect(sitemap()).rejects.toThrow('db down');
    });
});
