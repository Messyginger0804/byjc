import { revalidateTag, unstable_cache } from 'next/cache';
import db from '@/lib/drizzle';
import { jokes } from '@/db/schema';
import { shuffle } from '@/lib/jokesDeckShuffle';
import { toPublicJoke } from '@/lib/jokesApi';
import { log } from '@/lib/logger';
import { runTwice } from '@/lib/revalidateBlogs';

/** Tag of the cached joke list and of the deck built from it. */
export const JOKES_TAG = 'jokes';
export const DECK_SIZE = 50;

// Every joke, without a limit: the deck and the random route sample from this outside the cache. A failed query
// throws, so nothing is stored. The data cache refuses entries over 2 MB (thousands of jokes).
export const loadJokes = unstable_cache(
    () => db.select({ setup: jokes.setup, punchline: jokes.punchline }).from(jokes),
    ['jokes-public-list'],
    { revalidate: 86400, tags: [JOKES_TAG] },
);

/** Up to DECK_SIZE different jokes in random order, in the public shape. */
export async function loadDeck() {
    return shuffle(await loadJokes()).slice(0, DECK_SIZE).map(toPublicJoke);
}

function purge() {
    try {
        revalidateTag(JOKES_TAG, { expire: 0 });
    } catch (error) {
        log('warn', 'jokes.revalidate.failed', { error });
    }
}

/**
 * Drops the cached list and deck after a joke write. The write has happened, so a failure only logs.
 *
 * A read that began before the write can store the old list just after the purge, and it would then count as fresh
 * for a day. A second purge after the response is sent drops it (SECOND_PURGE_DELAY_MS in revalidateBlogs.js).
 */
export function revalidateJokes() {
    runTwice(purge, 'jokes.revalidate.failed');
}
