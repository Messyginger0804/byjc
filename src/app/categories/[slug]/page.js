import BlogLayoutThree from "@/components/Blog/BlogLayoutThree";
import Categories from "@/components/Blog/Categories";
import { slug } from "github-slugger";
import { DEFAULT_BLOG_TAG } from "@/lib/blogPresentation";
import siteMetadata from "@/utils/metaData";
import { notFound } from "next/navigation";
import { unstable_cache } from "next/cache";
import { getPublishedBlogs } from "@/lib/queries/blogs";
import { BLOG_CACHE_TAG } from "@/lib/revalidateBlogs";
import JsonLd from "@/components/JsonLd";
import { Reveal } from "@/components/Motion";

// PostgreSQL is a runtime dependency; do not require it while building an image.
// force-dynamic ignores route-level `revalidate`, so the list is cached explicitly (lazily, at request time)
// for 60 seconds and refreshed on demand through the shared blogs tag (src/lib/revalidateBlogs.js).
export const dynamic = 'force-dynamic';

const getCachedBlogs = unstable_cache(() => getPublishedBlogs(500), ['categories-list'], { revalidate: 60, tags: [BLOG_CACHE_TAG] });

export async function generateMetadata({ params }) {
    const { slug: categorySlug } = await params;
    const categoryName = categorySlug.replaceAll("-", " ");
    const capitalizedName = categoryName.charAt(0).toUpperCase() + categoryName.slice(1);

    return {
        title: `${capitalizedName} Blogs`,
        description: `Learn more about ${categoryName === "all" ? "web development" : categoryName} through my collection of blogs and tutorials`,
        keywords: [
            categoryName,
            `${categoryName} blog`,
            `${categoryName} tutorial`,
            `${categoryName} web development`,
            "JC Ashley",
        ],
        openGraph: {
            title: `${capitalizedName} Blogs | By JC`,
            description: `Learn more about ${categoryName === "all" ? "web development" : categoryName} through my collection of blogs and tutorials`,
            url: `${siteMetadata.siteUrl}/categories/${categorySlug}`,
            siteName: siteMetadata.title,
            locale: "en_US",
            type: "website",
        },
        twitter: {
            card: "summary_large_image",
            title: `${capitalizedName} Blogs | By JC`,
            description: `Learn more about ${categoryName === "all" ? "web development" : categoryName} through my collection of blogs and tutorials`,
        },
        alternates: {
            canonical: `${siteMetadata.siteUrl}/categories/${categorySlug}`,
        },
    };
}

export default async function CategoryPage({ params }) {
    const { slug: categorySlug } = await params;
    const allBlogs = await getCachedBlogs();

    const allCategories = ["all"];
    const filteredBlogs = allBlogs.filter((blog) => {
        // Blogs without usable tags are shown under the same "General" fallback the cards use.
        const usableTags = blog.tags.filter((tag) => typeof tag === "string" && tag.trim());
        const tags = usableTags.length ? usableTags : [DEFAULT_BLOG_TAG];
        return tags.some((tag) => {
            const slugged = slug(tag);
            if (!allCategories.includes(slugged)) allCategories.push(slugged);
            if (categorySlug === "all") return true;
            return slugged === categorySlug;
        });
    });

    // "Unknown" means no published post carries the category; "all" always exists, even before the first post.
    if (categorySlug !== "all" && !allCategories.includes(categorySlug)) notFound();

    return (
        <div className="pb-24">
            <JsonLd
                data={{
                    "@context": "https://schema.org",
                    "@type": "CollectionPage",
                    "name": `${categorySlug === "all" ? "All" : categorySlug.replaceAll("-", " ")} Blogs`,
                    "url": `${siteMetadata.siteUrl}/categories/${categorySlug}`,
                    "description": `Learn more about ${categorySlug === "all" ? "web development" : categorySlug.replaceAll("-", " ")} through my collection of blogs and tutorials`,
                    "author": {
                        "@type": "Person",
                        "name": siteMetadata.author,
                        "url": siteMetadata.siteUrl + "/portfolio",
                    },
                }}
            />
            <header className="container-page pt-8 md:pt-12">
                <p className="eyebrow text-gradient reveal-up" style={{ "--i": 0 }}>Category</p>
                <h1 className="display-lg font-display mt-3 break-words reveal-up" style={{ "--i": 1 }}>#{categorySlug}</h1>
                <p className="mt-4 text-lg text-muted reveal-up" style={{ "--i": 2 }}>Discover more categories and expand your knowledge!</p>
            </header>
            <Categories categories={allCategories} currentSlug={categorySlug} />
            <div className="container-page grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 md:gap-6 mt-10 md:mt-14">
                {filteredBlogs.map((blog, i) =>
                    i < 6 ? (
                        // Above the fold: CSS entrance so content is visible before JS hydrates.
                        <div key={blog.id ?? blog.slug} className="reveal-up" style={{ "--i": i }}>
                            <BlogLayoutThree blog={blog} />
                        </div>
                    ) : (
                        <Reveal key={blog.id ?? blog.slug}>
                            <BlogLayoutThree blog={blog} />
                        </Reveal>
                    )
                )}
            </div>
        </div>
    );
}
