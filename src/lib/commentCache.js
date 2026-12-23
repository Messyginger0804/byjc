import { unstable_cache } from 'next/cache';
import { desc, eq } from 'drizzle-orm';
import db from '@/lib/drizzle';
import { MAX_WINDOW_SECONDS } from '@/lib/publishWindow';
import { purgeTagsTwice } from '@/lib/revalidateBlogs';
import { comments } from '../../db/schema.js';

// The post page carries at most this many comments, the newest. A longer thread is completed in the browser: a
// comment may have 2,000 characters, and the page holds each one twice (markup and data).
export const PAGE_COMMENTS = 30;

// Raise it when the shape of the stored entry changes, so entries written by an older version are not read.
const VERSION = 'v1';

const tagOf = (blogId) => `comments:${blogId}`;

async function readNewest(blogId) {
    // One more than the page shows, to know whether there are others. Same order as GET /api/comments.
    const rows = await db
        .select({ id: comments.id, name: comments.name, body: comments.body, created_at: comments.created_at })
        .from(comments)
        .where(eq(comments.blog_id, blogId))
        .orderBy(desc(comments.created_at), desc(comments.id))
        .limit(PAGE_COMMENTS + 1);
    return {
        // A stored entry is JSON; a fresh one gets the same date strings, so both read alike.
        comments: rows.slice(0, PAGE_COMMENTS).reverse().map((row) => ({ ...row, created_at: row.created_at.toISOString() })),
        complete: rows.length <= PAGE_COMMENTS,
    };
}

/**
 * The newest comments of a post, oldest first, and whether they are the whole thread. The caller has checked that
 * the post is public. Every page that calls this gets the tag of the thread and is dropped by purgeComments.
 */
export function getPageComments(blogId) {
    // The id is an argument, so it is part of the key. The tag is not.
    return unstable_cache(readNewest, ['page-comments', VERSION], { revalidate: MAX_WINDOW_SECONDS, tags: [tagOf(blogId)] })(blogId);
}

/** Call it after a comment of the post was stored or deleted: its page is rendered anew on the next request. */
export function purgeComments(blogId) {
    purgeTagsTwice(tagOf(blogId));
}
