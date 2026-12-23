import { beforeEach, describe, expect, it, vi } from 'vitest';

const rows = vi.hoisted(() => ({ value: [] }));
const windows = vi.hoisted(() => []);

vi.mock('next/cache', () => ({
    revalidatePath: vi.fn(),
    revalidateTag: vi.fn(),
    unstable_cache: (fn, key, { revalidate }) => (key[0] === 'publish-window' ? async () => { windows.push(revalidate); } : fn),
}));
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('NEXT_HTTP_ERROR_FALLBACK;404'); } }));
vi.mock('@/lib/queries/blogs', () => ({
    getPublishedRows: vi.fn(async () => {
        if (rows.value instanceof Error) throw rows.value;
        return rows.value;
    }),
    getPublishedRowBySlug: vi.fn(),
}));

import { JSDOM } from 'jsdom';
import { resolveRouteData } from 'next/dist/build/webpack/loaders/metadata/resolve-route-data.js';
import { GET } from '@/app/sitemap.xml/[[...index]]/route.js';
import siteMetadata from '@/utils/metaData';

const host = siteMetadata.siteUrl;
const get = (index) => GET(new Request('http://localhost/sitemap.xml'), { params: Promise.resolve({ index }) });

async function sitemap() {
    const text = await (await get()).text();
    const { document } = new JSDOM(text, { contentType: 'application/xml' }).window;
    return [...document.getElementsByTagName('url')].map((element) => ({
        url: element.getElementsByTagName('loc')[0].textContent,
        lastModified: element.getElementsByTagName('lastmod')[0]?.textContent,
    }));
}

describe('sitemap route', () => {
    beforeEach(() => {
        rows.value = [];
        windows.length = 0;
    });

    it('lists the home page, public static pages and published posts on the canonical host', async () => {
        rows.value = [
            { slug: 'a', updated_at: '2026-02-01T00:00:00Z', published_at: '2026-01-01T00:00:00Z' },
            { slug: 'b', updated_at: null, published_at: '2026-01-05T00:00:00Z' },
        ];

        const entries = await sitemap();
        const urls = entries.map((e) => e.url);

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
        expect(entries.find((e) => e.url === `${host}/blogs/a`).lastModified).toBe('2026-02-01T00:00:00.000Z');
        expect(entries.find((e) => e.url === `${host}/blogs/b`).lastModified).toBe('2026-01-05T00:00:00.000Z');
    });

    it('writes the same bytes as the sitemap.js convention of Next.js', async () => {
        rows.value = [
            { slug: 'a', updated_at: '2026-02-01T00:00:00Z', published_at: '2026-01-01T00:00:00Z' },
            { slug: 'b', updated_at: null, published_at: '2026-01-05T00:00:00Z' },
        ];
        const page = (path, changeFrequency, priority) => ({ url: `${host}${path}`, changeFrequency, priority });
        const post = (slug, date) => ({ url: `${host}/blogs/${slug}`, lastModified: new Date(date), changeFrequency: 'weekly', priority: 0.7 });
        expect(await (await get()).text()).toBe(resolveRouteData([
            page('', 'weekly', 1),
            page('/about', 'monthly', 0.8),
            page('/blogs', 'weekly', 0.8),
            page('/contact', 'monthly', 0.8),
            page('/jokes', 'monthly', 0.8),
            page('/portfolio', 'monthly', 0.8),
            page('/privacy-policy', 'monthly', 0.8),
            post('a', '2026-02-01T00:00:00Z'),
            post('b', '2026-01-05T00:00:00Z'),
        ], 'sitemap'));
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

    it('has every public post, leaves a scheduled one out and is stored until that one is due', async () => {
        rows.value = [
            { slug: 'soon', updated_at: null, published_at: new Date(Date.now() + 30_000).toISOString() },
            ...Array.from({ length: 60 }, (_, i) => ({ slug: `p${i}`, updated_at: null, published_at: '2026-01-05T00:00:00Z' })),
        ];
        const posts = (await sitemap()).filter((e) => e.url.includes('/blogs/'));
        expect(posts).toHaveLength(60);
        expect(posts.some((e) => e.url.endsWith('/soon'))).toBe(false);
        expect(windows).toHaveLength(1);
        expect(windows[0]).toBeLessThanOrEqual(31);
    });

    it('leaves Cache-Control to Next.js and is not found below its own path', async () => {
        const response = await get();
        expect(response.headers.get('content-type')).toBe('application/xml');
        expect(response.headers.get('cache-control')).toBeNull();
        await expect(get(['x'])).rejects.toThrow('404');
    });

    it('rejects when the post query fails so a postless sitemap is never produced or cached', async () => {
        rows.value = new Error('db down');
        await expect(get()).rejects.toThrow('db down');
    });
});
