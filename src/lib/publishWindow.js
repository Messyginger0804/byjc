import { unstable_cache } from 'next/cache';

// Upper bound for every stored copy of published posts: pages, feed, sitemap and the rows behind them. Page files
// repeat the number as `export const revalidate`, because Next.js only accepts a literal there.
export const MAX_WINDOW_SECONDS = 86400;

// For a stored "not found". Only a write turns it into something else, and a write purges it.
export const NOT_FOUND_WINDOW_SECONDS = 3600;

/**
 * Whole seconds until the next scheduled post is due, between 1 and `cap`. One second is added so that the copy
 * is renewed after the publish time, never just before it. `now` is a time in milliseconds; `published_at` may
 * be a Date or a string.
 */
export function secondsUntilNext(rows, now, cap = MAX_WINDOW_SECONDS) {
    let next = Infinity;
    for (const row of rows) {
        const due = new Date(row.published_at).getTime();
        if (due > now && due < next) next = due;
    }
    return Math.max(1, Math.min(cap, Math.ceil((next - now) / 1000) + 1));
}

/**
 * Lets the page or route handler being rendered be stored for at most `seconds` (1 or more). Route segment config
 * cannot depend on data, but a cached call shortens the window of the render it is made in. Call it in the render
 * itself: inside another unstable_cache callback it has no effect on the page.
 */
export async function applyWindow(seconds) {
    await unstable_cache(async () => true, ['publish-window'], { revalidate: seconds })();
}
