import { text } from 'node:stream/consumers';
import { prerenderToNodeStream } from 'react-dom/static';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ rows: [], thread: [], windows: [], sql: [], failComments: false, rowGone: false }));

vi.mock('@/lib/queries/blogs', () => ({
    getPublishedRows: async () => { m.sql.push('list'); return m.rows.map((row) => ({ ...row, content: undefined })); },
    getPublishedRowBySlug: async (slug) => { m.sql.push('post'); return m.rowGone ? null : m.rows.find((row) => row.slug === slug) ?? null; },
}));
vi.mock('@/lib/drizzle', () => {
    const query = { from: () => query, where: () => query, orderBy: () => query, limit: async (count) => {
        m.sql.push('comments');
        if (m.failComments) throw new Error('database away');
        return m.thread.slice(0, count);
    } };
    return { default: { select: () => query } };
});
// No data cache here: every call runs, and the windows a render asks for are recorded.
vi.mock('next/cache', () => ({
    unstable_cache: (read, key, options = {}) => async (...args) => { m.windows.push(options.revalidate); return read(...args); },
    revalidateTag: vi.fn(),
    revalidatePath: vi.fn(),
}));
vi.mock('next/navigation', () => ({
    notFound: () => { throw new Error('NOT_FOUND'); },
    useRouter: () => ({ refresh: () => {} }),
    usePathname: () => '/blogs/a-post',
}));

import BlogPage, { generateMetadata, revalidate } from './page';

const row = (over = {}) => ({
    id: 7, slug: 'a-post', title: 'A Post', description: 'About it', author: 'JC', tags: ['testing'], image_url: null,
    published_at: new Date('2026-01-02T03:00:00Z'), updated_at: null, content: 'Hello.', ...over,
});
const comment = (id) => ({ id, name: `Reader ${id}`, body: `Comment ${id}`, created_at: new Date(Date.UTC(2026, 0, 3, 0, 0, id)) });
const params = (slug = 'a-post') => ({ params: Promise.resolve({ slug }) });
const html = async (slug) => text((await prerenderToNodeStream(await BlogPage(params(slug)))).prelude);
const smallest = () => Math.min(...m.windows.filter((seconds) => typeof seconds === 'number'));

beforeEach(() => {
    Object.assign(m, { rows: [row()], thread: [], windows: [], sql: [], failComments: false, rowGone: false });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('table of contents', () => {
    const contents = async (source) => {
        m.rows = [row({ content: source })];
        const page = await html();
        const list = page.slice(page.indexOf('<details'), page.indexOf('</details>'));
        return {
            links: [...list.matchAll(/<a href="#([^"]+)" data-level="(\w+)"[^>]*>(.*?)<\/a>/g)]
                .map(([, slug, level, label]) => ({ slug, level, text: label.replace(/<[^>]+>/g, '') })),
            ids: [...page.matchAll(/<h[1-6] id="([^"]+)"/g)].map(([, id]) => id),
        };
    };

    it('links to ids that exist, for headings with links, code and emphasis', async () => {
        const { links, ids } = await contents('# What is [Vercel](https://vercel.com/)?\n\n## Use `next build`\n\n### *Very* **bold** ~~old~~\n\n## Plain');
        expect(links).toEqual([
            { slug: 'what-is-vercel', level: 'one', text: 'What is Vercel?' },
            { slug: 'use-next-build', level: 'two', text: 'Use next build' },
            { slug: 'very-bold-old', level: 'three', text: 'Very bold old' },
            { slug: 'plain', level: 'two', text: 'Plain' },
        ]);
        expect(links.map(({ slug }) => slug)).toEqual(ids);
    });

    it('leaves out the heading that footnotes generate', async () => {
        const { links } = await contents('## Real\n\nText[^1]\n\n[^1]: The note.');
        expect(links.map(({ slug }) => slug)).toEqual(['real']);
    });
});

describe('how long the page is kept', () => {
    it('is a day for a public post', async () => {
        await html();
        expect(revalidate).toBe(86400);
        expect(smallest()).toBe(86400);
    });

    it('ends when a scheduled post is due, in the page and in its metadata', async () => {
        for (const run of [html, () => generateMetadata(params())]) {
            m.windows = [];
            m.rows = [row({ published_at: new Date(Date.now() + 40_000) })];
            await Promise.resolve(run()).catch((error) => expect(error.message).toBe('NOT_FOUND'));
            expect(smallest()).toBeGreaterThan(0);
            expect(smallest()).toBeLessThanOrEqual(41);
        }
        await expect(html()).rejects.toThrow('NOT_FOUND');
    });

    it('is an hour at most for an unknown slug, which costs no query for the post', async () => {
        await expect(html('nope')).rejects.toThrow('NOT_FOUND');
        expect(smallest()).toBeLessThanOrEqual(3600);
        expect(m.sql).not.toContain('post');
        expect(m.sql).not.toContain('comments');
    });

    it('is a minute when the post is in the list but its row is gone', async () => {
        m.rowGone = true;
        await expect(html()).rejects.toThrow('NOT_FOUND');
        expect(smallest()).toBe(60);
    });
});

describe('comments in the page', () => {
    it('are in the HTML, oldest first', async () => {
        m.thread = [comment(3), comment(2), comment(1)];
        const page = await html();
        const places = [1, 2, 3].map((id) => page.indexOf(`Comment ${id}<`));
        expect(Math.min(...places)).toBeGreaterThan(0);
        expect(places).toEqual([...places].sort((a, b) => a - b));
    });

    it('are the newest 30 of a longer thread', async () => {
        m.thread = Array.from({ length: 35 }, (_, index) => comment(35 - index));
        const page = await html();
        expect(page.match(/>Comment \d+</g)).toHaveLength(30);
        expect(page).toContain('>Comment 6<');
        expect(page).not.toContain('>Comment 5<');
    });

    it('leave the post readable when they cannot be read, and the page is renewed within a minute', async () => {
        m.failComments = true;
        const page = await html();
        expect(page).toContain('Hello.');
        expect(page).toContain('Loading comments...');
        expect(smallest()).toBe(60);
    });
});

describe('metadata', () => {
    const image = async (image_url) => {
        m.rows = [row({ image_url })];
        const { openGraph, twitter } = await generateMetadata(params());
        expect(twitter.images).toEqual(openGraph.images);
        return new URL(openGraph.images[0].url).pathname;
    };

    it('uses the JPEG card of a cover that has one, and the cover itself otherwise', async () => {
        expect(await image('/blog-images/react-hooks.png')).toBe('/blog-images/react-hooks.og.jpg');
        expect(await image('/blog-images/github.jpeg')).toBe('/blog-images/github.jpeg');
    });

    it('uses the default card for a post without an image', async () => {
        expect(await image(null)).toBe('/opengraph-image');
    });
});
