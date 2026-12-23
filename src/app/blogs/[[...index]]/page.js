import FeaturedPosts from '@/components/Home/FeaturedPosts';
import HomeCover from '@/components/Home/HomeCover';
import siteMetadata from '@/utils/metaData';
import { notFound } from 'next/navigation';
import { listVisible } from '@/lib/publishedPosts';
import { applyWindow } from '@/lib/publishWindow';
import { isRouteRoot } from '@/lib/routePath';
import { createPageMetadata, createBlogJsonLd } from '@/lib/metadata';
import JsonLd from '@/components/JsonLd';

// Rendered on the first request and stored until a blog write purges it, the next scheduled post is due, or a day has
// passed (MAX_WINDOW_SECONDS). A page without a dynamic segment would be rendered by `next build`, which has no
// database, so the list is an optional catch-all with no params to prerender.
export const revalidate = 86400;

export async function generateStaticParams() {
    return [];
}

const loadPosts = () => listVisible(Date.now(), 50);

export async function generateMetadata() {
    return createPageMetadata({
        title: 'Blogs By JC',
        description: 'Explore insightful blogs, tech tips, and tutorials brought to you by JC. Discover solutions, ideas, and innovations in the tech world.',
        keywords: [
            "blog",
            "tech blog",
            "software development blog",
            "tutorials",
            "web development articles",
            "JC Ashley blog",
        ],
        url: `${siteMetadata.siteUrl}/blogs`,
        ogTitle: 'Blogs | By JC',
    });
}

export default async function BlogsPage({ params }) {
    const { index } = await params;
    if (!isRouteRoot(index)) notFound();

    const { posts: blogList, window } = await loadPosts();
    await applyWindow(window);

    return (
        <div className="pb-24">
            <JsonLd data={createBlogJsonLd()} />
            <HomeCover blogs={blogList} />
            <FeaturedPosts blogs={blogList} />
        </div>
    );
}
