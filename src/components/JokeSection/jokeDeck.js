import { shuffle } from '@/lib/jokesDeckShuffle';

export const DECK_URL = '/api/jokes/deck/1';
// A turn waits this long for the deck, so that a single random joke can still arrive within the 2 s beat.
export const DECK_PATIENCE_MS = 1500;
// The request itself is given up after this long, and the next turn asks again.
export const DECK_TIMEOUT_MS = 4000;

async function fetchDeck(schedule, cancel) {
  const controller = new AbortController();
  const timer = schedule(() => controller.abort(), DECK_TIMEOUT_MS);
  try {
    const res = await fetch(DECK_URL, { signal: controller.signal });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? data.filter((joke) => typeof joke?.setup === 'string') : [];
  } catch {
    return [];
  } finally {
    cancel(timer);
  }
}

/**
 * One visit's walk through the deck. The order is shuffled here as well, because every visitor gets the same
 * cached deck. `load` asks for it at most once at a time, and again after a failed or empty answer.
 */
export function createJokeDeck({ schedule, cancel }) {
  let cards = [];
  let position = 0;
  let request = null;
  let last = null;

  const load = () => {
    if (cards.length) return Promise.resolve();
    request ??= fetchDeck(schedule, cancel).then((list) => {
      cards = shuffle(list);
      position = 0;
      request = null;
    });
    return request;
  };

  // Resolves when the deck has answered or the patience has run out. A late deck still serves the next turn.
  const ready = () => new Promise((resolve) => {
    const timer = schedule(resolve, DECK_PATIENCE_MS);
    load().then(() => {
      cancel(timer);
      resolve();
    });
  });

  // The next card that is not the joke just shown, or null when the deck has none.
  const take = () => {
    for (let tries = 0; tries < cards.length; tries += 1) {
      if (position >= cards.length) {
        cards = shuffle(cards);
        position = 0;
      }
      const card = cards[position++];
      if (card.setup !== last || cards.length === 1) {
        last = card.setup;
        return card;
      }
    }
    return null;
  };

  /** Marks a joke that came from somewhere else (a restored one) as just shown. */
  const avoid = (setup) => { last = setup; };

  return { load, ready, take, avoid };
}
