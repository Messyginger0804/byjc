import { listVisible } from '@/lib/publishedPosts';
import { applyWindow } from '@/lib/publishWindow';
import { log } from '@/lib/logger';

const FETCH_LIMIT = 8;

// CI builds have no database. Only the build fails soft; at runtime a failed query must throw so ISR
// keeps serving the last good page instead of replacing it with the empty fallback.
const isBuildPhase = () => process.env.NEXT_PHASE === 'phase-production-build';

/**
 * Latest published posts for the home page, newest first. Call it while rendering: it also sets how long the page
 * may be stored. During `next build` a database failure logs a warning and returns [] so the page prerenders its
 * fallback, which is renewed by the first visit. At runtime the error propagates, and Next.js keeps serving the
 * previously generated page when a revalidation throws.
 *
 * @param {number} [count=4]
 * @returns {Promise<object[]>}
 */
export async function loadLatestPosts(count = 4) {
    try {
        const { posts, window } = await listVisible(Date.now(), FETCH_LIMIT);
        await applyWindow(window);
        return posts.slice(0, count);
    } catch (error) {
        if (!isBuildPhase()) throw error;
        log('warn', 'home.latest_posts.failed', { error });
        // Without this the page without posts would be served for a day.
        await applyWindow(1);
        return [];
    }
}
