import { setTimeout as sleep } from 'node:timers/promises';
import { revalidatePath, revalidateTag } from 'next/cache';
import { after } from 'next/server';
import { log } from './logger.js';

/** Tag of every stored copy of published posts (src/lib/publishedPosts.js), and so of every page that reads one. */
export const BLOG_CACHE_TAG = 'blogs';

/**
 * How long after a write the second purge runs: longer than a read that began before the write may take (the
 * statement timeout in db.js), plus the render. The write routes set `maxDuration` to leave room for it.
 */
export const SECOND_PURGE_DELAY_MS = 12_000;

const STOP_SIGNALS = ['SIGTERM', 'SIGINT'];
const STOP_KEY = Symbol.for('byjc.blogs.stop');

// Next.js finishes `after` work before it exits, so without this a stop (Docker's SIGTERM, Ctrl-C) soon after a write
// would last the whole delay, longer than the 10 seconds Docker waits, and the purge would be lost to the kill.
function watchStopSignals() {
    const controller = new AbortController();
    for (const signal of STOP_SIGNALS) {
        // Ahead of other one-time listeners, so that the count below still includes them.
        process.prependOnceListener(signal, () => {
            controller.abort();
            // A listener replaces the default action. Where nothing else handles the signal (a build worker, a
            // script), send it again so that the process still ends: one turn of the event loop later, because the
            // waiting purge resumes only after this listener has returned.
            if (!process.listenerCount(signal)) setImmediate(() => process.kill(process.pid, signal));
        });
    }
    return controller.signal;
}

// Registered when the module loads, which is before a write route handles its first request: a signal that arrives
// while that write is still at the database is remembered. One set of listeners per process, however many bundles
// hold this module.
const stopSignal = (globalThis[STOP_KEY] ??= watchStopSignals());

function purge(slugs) {
    try {
        revalidateTag(BLOG_CACHE_TAG, { expire: 0 });
        revalidatePath('/blogs');
        revalidatePath('/');
        revalidatePath('/feed.xml');
        revalidatePath('/sitemap.xml');
        revalidatePath('/categories/[slug]', 'page');
        for (const slug of slugs) {
            revalidatePath(`/blogs/${slug}`);
        }
    } catch (error) {
        log('warn', 'blogs.revalidate.failed', { error });
    }
}

/**
 * Runs the purge `run` now, and once more after the response and SECOND_PURGE_DELAY_MS, or at once when the server is
 * told to stop. `run` must not throw. `failedEvent` is logged when the second run cannot be scheduled.
 */
export function runTwice(run, failedEvent) {
    run();
    try {
        after(async () => {
            // Rejects only when the server is stopping; the purge then runs at once.
            await sleep(SECOND_PURGE_DELAY_MS, undefined, { signal: stopSignal }).catch(() => {});
            run();
        });
    } catch (error) {
        log('warn', failedEvent, { error });
    }
}

/**
 * Expires `tags` now and again SECOND_PURGE_DELAY_MS later, for the reason given at revalidateBlogPaths. Never
 * throws, because the write it follows has succeeded. A route that calls it needs a `maxDuration` that leaves room
 * for the delay.
 */
export function purgeTagsTwice(...tags) {
    runTwice(() => {
        try {
            for (const tag of tags) revalidateTag(tag, { expire: 0 });
        } catch (error) {
            log('warn', 'cache.purge.failed', { tags, error });
        }
    }, 'cache.purge.failed');
}

/**
 * Drop stored blog pages and data after a write so publish/schedule changes show immediately: the home page,
 * /blogs, the post itself, the RSS feed, the sitemap and every category page. Category slugs derive from tags,
 * which may have just changed (old and new), so the whole /categories/[slug] route is invalidated rather than
 * individual slugs.
 *
 * A render that read the database just before the write can store its result just after the purge, and that old
 * copy would then count as fresh for a day. A second purge after the response is sent drops it. It cannot catch a
 * render that read the old rows before it and is stored after it; that copy stays until the next write or the end of
 * its window. A third purge would not help: Next.js applies what `after` callbacks of one request purge only when
 * all of them have finished, so a later one would hold back the second.
 */
export function revalidateBlogPaths(...slugs) {
    const unique = new Set(slugs.filter(Boolean));
    runTwice(() => purge(unique), 'blogs.revalidate.failed');
}
