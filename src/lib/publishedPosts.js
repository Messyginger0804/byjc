import { unstable_cache } from 'next/cache';
import { getPublishedRowBySlug, getPublishedRows } from '@/lib/queries/blogs';
import { MAX_WINDOW_SECONDS, NOT_FOUND_WINDOW_SECONDS, secondsUntilNext } from '@/lib/publishWindow';
import { BLOG_CACHE_TAG } from '@/lib/revalidateBlogs';

// Raise it when the shape of the stored rows changes, so entries written by an older version are not read.
const VERSION = 'v1';

// Without `revalidate` Next.js would keep an entry for a year, and a purge that got lost would never heal.
const CACHE_OPTIONS = { revalidate: MAX_WINDOW_SECONDS, tags: [BLOG_CACHE_TAG] };

// null for a missing date and for one JavaScript cannot hold: direct SQL can store 'infinity'.
const toIso = (value) => {
    const date = value ? new Date(value) : null;
    return date && Number.isFinite(date.getTime()) ? date.toISOString() : null;
};

// The stored copy is JSON. Rows straight from the database get the same date strings, so both read alike.
const withIsoDates = (row) => ({ ...row, published_at: toIso(row.published_at), updated_at: toIso(row.updated_at) });

// Holds scheduled posts too, which is how the window below is known. They must not leave this module.
const readSnapshot = unstable_cache(
    // A post without a usable publish time is left out: it can be neither ordered nor scheduled.
    async () => (await getPublishedRows()).map(withIsoDates).filter((row) => row.published_at),
    ['published-posts', VERSION],
    CACHE_OPTIONS,
);

const readPost = unstable_cache(
    async (slug) => {
        const row = await getPublishedRowBySlug(slug);
        const post = row && withIsoDates(row);
        return post?.published_at ? post : null;
    },
    ['published-post', VERSION],
    CACHE_OPTIONS,
);

const isDue = (row, now) => new Date(row.published_at).getTime() <= now;

/**
 * The posts that are public at `now` (milliseconds), newest first, and the number of seconds a copy of this answer
 * may be kept (for `applyWindow`). Both come from one read and one clock value, so a post is always either listed
 * or counted in the window.
 */
export async function listVisible(now, limit = Infinity) {
    const rows = await readSnapshot();
    return {
        posts: rows.filter((row) => isDue(row, now)).slice(0, limit),
        window: secondsUntilNext(rows, now),
    };
}

/** Whether `slug` is a public post at `now`, and the number of seconds that answer may be kept. */
export async function resolvePost(slug, now) {
    const row = (await readSnapshot()).find((candidate) => candidate.slug === slug);
    if (!row) return { state: 'unknown', window: NOT_FOUND_WINDOW_SECONDS };
    if (!isDue(row, now)) return { state: 'scheduled', window: secondsUntilNext([row], now) };
    return { state: 'live', window: MAX_WINDOW_SECONDS };
}

/**
 * One public post with its content, or null. The stored copy ignores the publish time (the query does not compare
 * it with the database clock), so a small clock difference cannot store "missing" for a day; this check decides.
 */
export async function getPostContent(slug) {
    const post = await readPost(slug);
    return post && isDue(post, Date.now()) ? post : null;
}
