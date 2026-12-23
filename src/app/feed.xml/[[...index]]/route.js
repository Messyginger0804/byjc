import { notFound } from 'next/navigation';
import { listVisible } from '@/lib/publishedPosts';
import { applyWindow } from '@/lib/publishWindow';
import { isRouteRoot } from '@/lib/routePath';
import siteMetadata from '@/utils/metaData';

// Rendered on the first request and stored until a blog write purges it, the next scheduled post is due, or a day has
// passed (MAX_WINDOW_SECONDS). `next build` has no database, so this is an optional catch-all with no params to
// prerender. The response sets no Cache-Control: it would replace the one Next.js derives from the window.
export const revalidate = 86400;

export async function generateStaticParams() {
    return [];
}

// Escape text for element content so `&`, `<` and `]]>` can never break the document.
const escapeXml = (value) => String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

export async function GET(_request, { params }) {
    const { index } = await params;
    if (!isRouteRoot(index)) notFound();

    // A failed read has to throw: any response returned here, an error too, would be stored as the feed.
    const { posts: items, window } = await listVisible(Date.now(), 25);
    await applyWindow(window);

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
        headers: { 'Content-Type': 'application/xml' },
    });
}
