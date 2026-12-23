import { beforeEach, describe, expect, it, vi } from 'vitest';
import { JSDOM } from 'jsdom';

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

import siteMetadata from '@/utils/metaData';
import { GET } from './route.js';

const post = (over = {}) => ({
    title: 'Plain title',
    description: 'Plain description',
    slug: 'plain',
    author: 'Jane Doe',
    published_at: new Date('2026-03-02T10:00:00Z'),
    updated_at: new Date('2026-03-02T10:00:00Z'),
    ...over,
});

const get = (index) => GET(new Request('http://localhost/feed.xml'), { params: Promise.resolve({ index }) });

async function parseFeed() {
    const res = await get();
    const text = await res.text();
    // The XML content type makes jsdom throw on malformed input.
    const dom = new JSDOM(text, { contentType: 'application/xml' });
    return { res, text, doc: dom.window.document };
}

const first = (el, name) => el.getElementsByTagName(name)[0];

beforeEach(() => {
    vi.clearAllMocks();
    rows.value = [post()];
    windows.length = 0;
});

describe('GET /feed.xml', () => {
    it('keeps ordinary items and their order', async () => {
        rows.value = [
            post({ title: 'Newer', slug: 'newer', published_at: new Date('2026-03-05T10:00:00Z') }),
            post({ title: 'Older', slug: 'older' }),
        ];
        const { doc } = await parseFeed();
        const items = [...doc.getElementsByTagName('item')];
        expect(items.map((i) => first(i, 'title').textContent)).toEqual(['Newer', 'Older']);
        expect(first(items[0], 'link').textContent).toBe(`${siteMetadata.siteUrl}/blogs/newer`);
        expect(first(items[0], 'pubDate').textContent).toBe('Thu, 05 Mar 2026 10:00:00 GMT');
    });

    it('stays well-formed and round-trips & < and ]]> in title, description and author', async () => {
        rows.value = [
            post({
                title: 'A & B <script> ]]> end',
                description: 'x ]]> y & <b>z</b>',
                author: 'Tom & <Jerry> ]]>',
            }),
        ];
        const { doc } = await parseFeed();
        const item = first(doc, 'item');
        expect(first(item, 'title').textContent).toBe('A & B <script> ]]> end');
        expect(first(item, 'description').textContent).toBe('x ]]> y & <b>z</b>');
        expect(first(item, 'author').textContent).toBe(`${siteMetadata.email} (Tom & <Jerry> ]]>)`);
    });

    it('writes each author as "email (name)" using the published site address', async () => {
        rows.value = [post({ author: 'Jane Doe' }), post({ slug: 'b', author: null })];
        const { doc } = await parseFeed();
        const authors = [...doc.getElementsByTagName('author')].map((a) => a.textContent);
        expect(authors).toEqual([
            `${siteMetadata.email} (Jane Doe)`,
            `${siteMetadata.email} (${siteMetadata.author})`,
        ]);
    });

    it("sets lastBuildDate to the newest post's date, not the request time", async () => {
        rows.value = [
            post({ slug: 'a', published_at: new Date('2026-03-05T10:00:00Z') }),
            post({ slug: 'b', published_at: new Date('2026-03-02T10:00:00Z') }),
        ];
        const { doc } = await parseFeed();
        expect(first(doc, 'lastBuildDate').textContent).toBe('Thu, 05 Mar 2026 10:00:00 GMT');
    });

    it('serves an empty feed with a parseable lastBuildDate when there are no posts', async () => {
        rows.value = [];
        const { doc } = await parseFeed();
        expect(Number.isNaN(Date.parse(first(doc, 'lastBuildDate').textContent))).toBe(false);
    });

    it('lists the 25 newest public posts, and leaves a scheduled one for the next render', async () => {
        rows.value = [
            post({ slug: 'soon', published_at: new Date(Date.now() + 30_000) }),
            ...Array.from({ length: 30 }, (_, i) => post({ slug: `p${i}` })),
        ];
        const { doc, text } = await parseFeed();
        expect(doc.getElementsByTagName('item')).toHaveLength(25);
        expect(text).toContain('/blogs/p0<');
        expect(text).not.toContain('soon');
        expect(windows).toHaveLength(1);
        expect(windows[0]).toBeLessThanOrEqual(31);
    });

    it('leaves Cache-Control to Next.js, which derives it from the window', async () => {
        const { res } = await parseFeed();
        expect(res.headers.get('content-type')).toBe('application/xml');
        expect(res.headers.get('cache-control')).toBeNull();
        expect(windows).toEqual([86400]);
    });

    it('throws when the read fails, so no failure is stored as the feed', async () => {
        rows.value = new Error('down');
        await expect(get()).rejects.toThrow('down');
    });

    it('is not found below its own path', async () => {
        await expect(get(['x'])).rejects.toThrow('404');
        expect((await get(['index'])).status).toBe(200);
    });
});
