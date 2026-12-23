// @vitest-environment node
import React from 'react';
import { renderToReadableStream } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const loadLatestPosts = vi.fn();
vi.mock('@/lib/latestPosts', () => ({ loadLatestPosts: (...a) => loadLatestPosts(...a) }));
vi.mock('@/components/Motion', () => {
    const Pass = ({ as: As = 'div', children, className }) => <As className={className}>{children}</As>;
    return { Reveal: Pass, Stagger: Pass, StaggerItem: Pass };
});
vi.mock('@/components/UI/ImageWithRetry', () => ({ default: () => <span /> }));

import BlogLayoutOne from '@/components/Blog/BlogLayoutOne';
import BlogLayoutThree from '@/components/Blog/BlogLayoutThree';
import BlogLayoutTwo from '@/components/Blog/BlogLayoutTwo';
import { sortBlogs } from '@/utils';
import HomeCover from './HomeCover';
import LatestWriting from './LatestWriting';

async function html(element) {
    const stream = await renderToReadableStream(element);
    await stream.allReady;
    return new Response(stream).text();
}

const post = (publishedAt) => ({ id: 1, slug: 'one', title: 'First post', tags: ['x'], published_at: publishedAt });

const CARDS = {
    HomeCover: (blog) => <HomeCover blogs={[blog]} />,
    BlogLayoutOne: (blog) => <BlogLayoutOne blog={blog} />,
    BlogLayoutTwo: (blog) => <BlogLayoutTwo blog={blog} />,
    BlogLayoutThree: (blog) => <BlogLayoutThree blog={blog} />,
    LatestWriting: (blog) => { loadLatestPosts.mockResolvedValue([blog]); return <LatestWriting />; },
};

// The server's zone must not change what a card prints: Vercel runs in UTC, the blog is dated in Chicago.
describe.each(['UTC', 'America/Chicago', 'Asia/Tokyo'])('card dates on a server in %s', (zone) => {
    const before = process.env.TZ;
    beforeAll(() => { process.env.TZ = zone; });
    afterAll(() => {
        if (before === undefined) delete process.env.TZ;
        else process.env.TZ = before;
    });

    it.each(Object.keys(CARDS))('%s prints the padded Chicago date', async (name) => {
        // 23:30 on 4 May in Chicago, already 5 May in UTC.
        expect(await html(CARDS[name](post('2026-05-05T04:30:00.000Z')))).toContain('>May 04, 2026</time>');
        expect(await html(CARDS[name](post(new Date('2026-01-01T06:00:00.000Z'))))).toContain('>Jan 01, 2026</time>');
    });
});

describe('sortBlogs', () => {
    it('puts the newest first, under either date key, without changing its input', () => {
        const blogs = [
            { slug: 'old', published_at: '2025-01-01T00:00:00Z' },
            { slug: 'new', publishedAt: new Date('2026-01-01T00:00:00Z') },
            { slug: 'mid', published_at: '2025-06-01T00:00:00Z' },
            { slug: 'mid-too', published_at: '2025-06-01T00:00:00Z' },
        ];
        expect(sortBlogs(blogs).map((b) => b.slug)).toEqual(['new', 'mid', 'mid-too', 'old']);
        expect(blogs[0].slug).toBe('old');
    });
});
