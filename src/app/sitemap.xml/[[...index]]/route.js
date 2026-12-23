import { notFound } from 'next/navigation';
import { listVisible } from '@/lib/publishedPosts';
import { applyWindow } from '@/lib/publishWindow';
import { isRouteRoot } from '@/lib/routePath';
import siteMetadata from '@/utils/metaData';

// A route handler instead of the `sitemap.js` convention, which Next.js runs either at build time (no database there)
// or on every request. Stored like the feed: until a blog write, the next scheduled post, or a day has passed
// (MAX_WINDOW_SECONDS).
export const revalidate = 86400;

export async function generateStaticParams() {
    return [];
}

const STATIC_PATHS = ['', '/about', '/blogs', '/contact', '/jokes', '/portfolio', '/privacy-policy'];

const urlElement = ({ url, lastModified, changeFrequency, priority }) => [
    '<url>',
    `<loc>${url}</loc>`,
    ...(lastModified ? [`<lastmod>${lastModified}</lastmod>`] : []),
    `<changefreq>${changeFrequency}</changefreq>`,
    `<priority>${priority}</priority>`,
    '</url>\n',
].join('\n');

export async function GET(_request, { params }) {
    const { index } = await params;
    if (!isRouteRoot(index)) notFound();

    // A failed read has to throw: a sitemap without posts would be stored for a day.
    const { posts, window } = await listVisible(Date.now());
    await applyWindow(window);
    const host = siteMetadata.siteUrl;

    const staticEntries = STATIC_PATHS.map((path) => ({
        url: `${host}${path}`,
        changeFrequency: path === '' || path === '/blogs' ? 'weekly' : 'monthly',
        priority: path === '' ? 1 : 0.8,
    }));
    const postEntries = posts.map((post) => ({
        url: `${host}/blogs/${post.slug}`,
        lastModified: post.updated_at || post.published_at,
        changeFrequency: 'weekly',
        priority: 0.7,
    }));

    const xml = [
        '<?xml version="1.0" encoding="UTF-8"?>\n',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n',
        ...[...staticEntries, ...postEntries].map(urlElement),
        '</urlset>\n',
    ].join('');

    return new Response(xml, { headers: { 'Content-Type': 'application/xml' } });
}
