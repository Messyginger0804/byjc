// The feed is database-backed; defer its module evaluation to runtime so image builds need no DB secret.
// force-dynamic ignores route-level `revalidate`, so the query is cached explicitly (lazily, at
// request time) for an hour. Failed queries throw and are therefore never cached.
export const dynamic = 'force-dynamic';

import { unstable_cache } from 'next/cache';
import db from '@/lib/drizzle';
import { blogs } from '../../../db/schema.js';
import { eq, and, lte, desc, sql } from 'drizzle-orm';
import siteMetadata from '@/utils/metaData';
import { BLOG_CACHE_TAG } from '@/lib/revalidateBlogs';

// Escape text for element content so `&`, `<` and `]]>` can never break the document.
const escapeXml = (value) => String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const getFeedRows = unstable_cache(async () => db.select({
    title: blogs.title,
    description: blogs.description,
    slug: blogs.slug,
    author: blogs.author,
    published_at: blogs.published_at,
    updated_at: blogs.updated_at,
}).from(blogs).where(
    and(eq(blogs.is_published, true), lte(blogs.published_at, sql`NOW()`))
).orderBy(desc(blogs.published_at)).limit(25), ['rss-feed-rows'], { revalidate: 3600, tags: [BLOG_CACHE_TAG] });

export async function GET() {
    let items;

    try {
        items = await getFeedRows();
    } catch (err) {
        console.error('[RSS] Error fetching blogs:', err);
        // Never serve (or let a CDN cache) an empty feed for a failed query.
        return new Response('Feed temporarily unavailable', {
            status: 503,
            headers: {
                'Content-Type': 'text/plain; charset=utf-8',
                'Cache-Control': 'no-store',
                'Retry-After': '60',
            },
        });
    }

    const rssItems = items.map(item => {
        const pubDate = new Date(item.published_at).toUTCString();
        const link = `${siteMetadata.siteUrl}/blogs/${item.slug}`;
        return `    <item>
      <title>${escapeXml(item.title)}</title>
      <link>${escapeXml(link)}</link>
      <guid isPermaLink="true">${escapeXml(link)}</guid>
      <description>${escapeXml(item.description)}</description>
      <pubDate>${pubDate}</pubDate>
      <author>${escapeXml(`${siteMetadata.email} (${item.author || siteMetadata.author})`)}</author>
    </item>`;
    }).join('\n');

    // Newest post's date (rows are ordered newest first); the request time only when there are no posts.
    const lastBuildDate = (items.length ? new Date(items[0].published_at) : new Date()).toUTCString();

    const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${siteMetadata.title} - Blog</title>
    <link>${siteMetadata.siteUrl}</link>
    <description>${siteMetadata.description}</description>
    <language>${siteMetadata.language}</language>
    <lastBuildDate>${lastBuildDate}</lastBuildDate>
    <atom:link href="${siteMetadata.siteUrl}/feed.xml" rel="self" type="application/rss+xml" />
    <managingEditor>${siteMetadata.email} (${siteMetadata.author})</managingEditor>
    <webMaster>${siteMetadata.email} (${siteMetadata.author})</webMaster>
${rssItems}
  </channel>
</rss>`;

    return new Response(rss, {
        headers: {
            'Content-Type': 'application/xml',
            'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=600',
        },
    });
}
