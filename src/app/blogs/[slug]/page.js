// A day, the longest a copy is kept (MAX_WINDOW_SECONDS); Next.js needs a literal here. Every render shortens it to
// what its answer allows, see loadPost.
export const revalidate = 86400;

import { cache } from "react";
import BlogDetails from "@/components/Blog/BlogDetails";
import RenderMdx from "@/components/Blog/RenderMdx";
import Tag from "@/components/Elements/Tag";
import siteMetadata from "@/utils/metaData";
import { applyWindow } from "@/lib/publishWindow";
import { getPostContent, resolvePost } from "@/lib/publishedPosts";
import { getPageComments } from "@/lib/commentCache";
import { renderedMarkdown } from "@/lib/renderedMarkdown";
import { log } from "@/lib/logger";
import ogImages from "@/data/ogImages.json";
import { slug } from "github-slugger";
import ImageWithRetry from "@/components/UI/ImageWithRetry";
import CommentsSection from "@/components/Comments/CommentsSection";
import readingTime from "reading-time";
import { notFound } from "next/navigation";
import { getBlogImage, getPrimaryBlogTag } from "@/lib/blogPresentation";
import { DEFAULT_SOCIAL_IMAGE } from "@/lib/metadata";
import { computeToc } from "@/lib/toc";
import JsonLd from "@/components/JsonLd";
import ParallaxMedia from "@/components/Blog/ParallaxMedia";
import ScrollProgress from "@/components/Motion/ScrollProgress";

// How long a page is kept that could not be completed: it is worth another try soon.
const RETRY_SECONDS = 60;

// Opts the route into ISR: pages are rendered on first request and stored. Returning no params avoids touching the
// database at build time.
export async function generateStaticParams() {
    return [];
}

// The public post, or null. Shared by the page and its metadata, and it sets how long either may be stored: a "not
// found" for a scheduled post ends when the post is due.
const loadPost = cache(async function loadPost(slugParam) {
    const { state, window } = await resolvePost(slugParam, Date.now());
    if (state !== "live") {
        await applyWindow(window);
        return null;
    }
    const post = await getPostContent(slugParam);
    await applyWindow(post ? window : RETRY_SECONDS);
    return post;
});

// Without comments the post is still worth showing; the browser then asks for them.
async function loadComments(blogId) {
    try {
        return await getPageComments(blogId);
    } catch (error) {
        log("warn", "post.comments.unavailable", { blogId, error });
        await applyWindow(RETRY_SECONDS);
        return { comments: null, complete: false };
    }
}

function getOgImageUrl(blog) {
    const image = getBlogImage(blog);
    // A post without its own usable image shares the generated default card. Large PNG covers have a small JPEG card.
    const imageUrl = image === getBlogImage(null) ? DEFAULT_SOCIAL_IMAGE : ogImages[image] ?? image;
    return /^https?:/i.test(imageUrl) ? imageUrl : `${siteMetadata.siteUrl}${imageUrl}`;
}

export async function generateMetadata({ params }) {
    const { slug: blogSlug } = await params;
    const blog = await loadPost(blogSlug);
    if (!blog) return {};

    const publishedAt = new Date(blog.published_at).toISOString();
    const modifiedAt = new Date(blog.updated_at || blog.published_at).toISOString();
    const images = [{ url: getOgImageUrl(blog) }];

    return {
        title: blog.title,
        description: blog.description,
        keywords: blog.tags || [],
        openGraph: {
            title: blog.title,
            description: blog.description,
            url: `${siteMetadata.siteUrl}/blogs/${blog.slug}`,
            siteName: siteMetadata.title,
            locale: "en_US",
            type: "article",
            publishedTime: publishedAt,
            modifiedTime: modifiedAt,
            images,
            authors: [blog.author || siteMetadata.author],
        },
        twitter: {
            card: "summary_large_image",
            title: blog.title,
            description: blog.description,
            images,
        },
        alternates: {
            canonical: `${siteMetadata.siteUrl}/blogs/${blog.slug}`,
        },
    };
}

export default async function BlogPage({ params }) {
    const { slug: blogSlug } = await params;
    const blog = await loadPost(blogSlug);

    if (!blog) {
        notFound();
    }

    const [content, thread] = await Promise.all([renderedMarkdown(blog.content), loadComments(blog.id)]);
    const toc = computeToc(content);
    const rt = readingTime(blog.content);
    const image = getBlogImage(blog);
    const primaryTag = getPrimaryBlogTag(blog);

    const enrichedBlog = {
        ...blog,
        publishedAt: new Date(blog.published_at).toISOString(),
        readingTime: rt,
        toc,
    };

    const jsonLd = {
        "@context": "https://schema.org",
        "@type": "BlogPosting",
        "headline": blog.title,
        "description": blog.description,
        "image": [getOgImageUrl(blog)],
        "datePublished": new Date(blog.published_at).toISOString(),
        "dateModified": new Date(blog.updated_at || blog.published_at).toISOString(),
        "author": [{ "@type": "Person", "name": blog.author || siteMetadata.author, "url": siteMetadata.portfolio }],
    };

    return (
        <>
            <JsonLd data={jsonLd} />
            <ScrollProgress />
            <article className="container-page pb-16">
                <div className="relative isolate w-full h-[70vh] min-h-[26rem] mt-4 overflow-hidden rounded-3xl bg-ink">
                    <ParallaxMedia className="absolute inset-0">
                        <ImageWithRetry
                            src={image}
                            fallbackSrc={getBlogImage(null)}
                            alt={blog.title}
                            fill
                            className="object-cover object-center"
                            preload
                            sizes="(min-width: 1280px) 1280px, 100vw"
                            retries={3}
                            retryDelay={1500}
                        />
                    </ParallaxMedia>
                    <div className="absolute inset-0 z-10 bg-gradient-to-t from-ink via-ink/55 to-ink/10" />
                    <div className="absolute inset-x-0 bottom-0 z-20 p-6 sm:p-10 md:p-14 text-white">
                        <div className="reveal-up" style={{ "--i": 0 }}>
                            <Tag
                                name={primaryTag}
                                link={`/categories/${slug(primaryTag)}`}
                            />
                        </div>
                        <h1 className="display-lg font-display mt-5 max-w-4xl text-balance reveal-up" style={{ "--i": 1 }}>
                            {blog.title}
                        </h1>
                    </div>
                </div>
                <BlogDetails blog={enrichedBlog} slug={blogSlug} />

                <div className="grid grid-cols-12 gap-y-8 lg:gap-12 mt-12">
                    <div className="col-span-12 lg:col-span-4 order-first">
                        <details
                            className="glass rounded-2xl p-5 sticky top-24 max-h-[80vh] overflow-y-auto"
                            open
                        >
                            <summary className="eyebrow cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:focus-visible:ring-accent-bright">
                                Table of contents
                            </summary>
                            <ul className="mt-4 text-sm">
                                {toc.map((heading) => (
                                    <li key={`#${heading.slug}`} className="py-1">
                                        <a
                                            href={`#${heading.slug}`}
                                            data-level={heading.level}
                                            className="flex items-center justify-start rounded text-muted hover:text-accent dark:hover:text-accent-bright transition-colors data-[level=one]:font-semibold data-[level=two]:pl-0 data-[level=three]:pl-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:focus-visible:ring-accent-bright"
                                        >
                                            {heading.level === "three" && (
                                                <span className="flex w-1 h-1 rounded-full bg-accent dark:bg-accent-bright mr-2" aria-hidden="true" />
                                            )}
                                            <span>{heading.text}</span>
                                        </a>
                                    </li>
                                ))}
                            </ul>
                        </details>
                    </div>
                    <RenderMdx content={content} />
                </div>
                <CommentsSection key={blogSlug} slug={blogSlug} comments={thread.comments} complete={thread.complete} />
            </article>
        </>
    );
}
