// The sitemap lists database-backed posts; render it per request (never at build time) so image
// and CI builds need no database. The query is cached explicitly for an hour: a failed query throws
// and is therefore never cached, and the request fails instead of serving a sitemap without posts.
export const dynamic = 'force-dynamic';

import { unstable_cache } from 'next/cache';
import db from '@/lib/drizzle';
import { blogs } from '../../db/schema.js';
import { eq, and, lte, desc, sql } from 'drizzle-orm';
import siteMetadata from '@/utils/metaData';
import { BLOG_CACHE_TAG } from '@/lib/revalidateBlogs';

const STATIC_PATHS = ['', '/about', '/blogs', '/contact', '/jokes', '/portfolio', '/privacy-policy'];

// Same "published" filter as the RSS feed, without its 25-item limit.
const getPublishedRows = unstable_cache(async () => db.select({
    slug: blogs.slug,
    published_at: blogs.published_at,
    updated_at: blogs.updated_at,
}).from(blogs).where(
    and(eq(blogs.is_published, true), lte(blogs.published_at, sql`NOW()`))
).orderBy(desc(blogs.published_at)), ['sitemap-rows'], { revalidate: 3600, tags: [BLOG_CACHE_TAG] });

export default async function sitemap() {
    const rows = await getPublishedRows();
    const host = siteMetadata.siteUrl;

    const staticEntries = STATIC_PATHS.map((path) => ({
        url: `${host}${path}`,
        changeFrequency: path === '' || path === '/blogs' ? 'weekly' : 'monthly',
        priority: path === '' ? 1 : 0.8,
    }));

    const postEntries = rows.map((row) => ({
        url: `${host}/blogs/${row.slug}`,
        lastModified: new Date(row.updated_at || row.published_at),
        changeFrequency: 'weekly',
        priority: 0.7,
    }));

    return [...staticEntries, ...postEntries];
}
