import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import BlogDetails from './BlogDetails.js';
import BlogLayoutOne from './BlogLayoutOne.js';
import BlogLayoutTwo from './BlogLayoutTwo.js';
import BlogLayoutThree from './BlogLayoutThree.js';

// 22:30 on May 3 in Chicago, already May 4 in UTC: a component that used the machine's zone would show another day.
const blog = { slug: 'a', title: 'A', description: 'd', tags: ['t'], published_at: '2026-05-04T03:30:00.000Z' };

// Cards pad the day ("May 03"), the post page does not ("May 3"); both are meant.
const shownDay = (element) => /<time[^>]*>(?:<span[^>]*>Published<\/span>)?([^<]+)<\/time>/.exec(renderToStaticMarkup(element))?.[1];

describe('the date of a post', () => {
    afterEach(() => { vi.unstubAllEnvs(); });

    it.each(['UTC', 'America/Chicago', 'Asia/Tokyo'])('is the same day on the cards and on the post page on a server in %s', (zone) => {
        vi.stubEnv('TZ', zone);
        expect(shownDay(<BlogDetails blog={{ ...blog, publishedAt: blog.published_at }} />)).toBe('May 3, 2026');
        for (const Card of [BlogLayoutOne, BlogLayoutTwo, BlogLayoutThree]) {
            expect(shownDay(<Card blog={blog} />), Card.name).toBe('May 03, 2026');
        }
    });
});
