import { beforeEach, describe, expect, it, vi } from 'vitest';
import { JSDOM } from 'jsdom';

const rows = vi.hoisted(() => ({ value: [] }));

vi.mock('next/cache', () => ({ unstable_cache: (fn) => fn }));
vi.mock('@/lib/drizzle', () => {
    const chain = {};
    chain.from = vi.fn(() => chain);
    chain.where = vi.fn(() => chain);
    chain.orderBy = vi.fn(() => chain);
    chain.limit = vi.fn(async () => rows.value);
    return { default: { select: vi.fn(() => chain) } };
});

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

async function parseFeed() {
    const res = await GET();
    const text = await res.text();
    // The XML content type makes jsdom throw on malformed input.
    const dom = new JSDOM(text, { contentType: 'application/xml' });
    return { res, text, doc: dom.window.document };
}

const first = (el, name) => el.getElementsByTagName(name)[0];

beforeEach(() => {
    vi.clearAllMocks();
    rows.value = [post()];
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

    it('returns 503 when the query fails', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const db = (await import('@/lib/drizzle')).default;
        db.select.mockImplementationOnce(() => {
            throw new Error('down');
        });
        const res = await GET();
        expect(res.status).toBe(503);
    });
});
