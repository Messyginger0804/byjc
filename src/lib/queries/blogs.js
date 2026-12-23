import db from '@/lib/drizzle';
import { blogs } from '../../../db/schema.js';
import { eq, and, desc } from 'drizzle-orm';

const baseBlogFields = {
    id: blogs.id,
    title: blogs.title,
    description: blogs.description,
    slug: blogs.slug,
    author: blogs.author,
    tags: blogs.tags,
    image_url: blogs.image_url,
    published_at: blogs.published_at,
    updated_at: blogs.updated_at,
    is_published: blogs.is_published,
    featured_slot: blogs.featured_slot,
};

function normalizeTags(row) {
    return {
        ...row,
        tags: Array.isArray(row.tags) ? row.tags : (row.tags ? [row.tags] : []),
    };
}

/** Every published post without its content, newest first. Scheduled posts are included: the caller filters. */
export async function getPublishedRows() {
    const rows = await db
        .select(baseBlogFields)
        .from(blogs)
        .where(eq(blogs.is_published, true))
        .orderBy(desc(blogs.published_at), desc(blogs.id));

    return rows.map(normalizeTags);
}

/** One published post with its content, or null. Like getPublishedRows it does not look at the publish time. */
export async function getPublishedRowBySlug(slug) {
    const [row] = await db
        .select({ ...baseBlogFields, content: blogs.content })
        .from(blogs)
        .where(and(eq(blogs.slug, slug), eq(blogs.is_published, true)));

    return row ? { ...normalizeTags(row), content: row.content || '' } : null;
}
