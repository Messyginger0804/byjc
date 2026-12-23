import { AVATAR_DEFAULT, AVATAR_THINKING, AVATAR_LOL } from './constants';
import { saveCachedJoke, clearCachedJoke, startTypewriter } from './jokeStorage';

/** The next joke of the deck, or a single random one when there is no deck. Null when both fail. */
export async function pickJoke(deck, mountedRef) {
  await deck.ready();
  if (!mountedRef.current) return null;
  const card = deck.take();
  if (card) return card;
  try {
    const res = await fetch('/api/jokes/random');
    if (!res.ok) throw new Error('Failed to fetch');
    const joke = await res.json();
    if (joke) deck.avoid(joke.setup);
    return joke;
  } catch {
    return null;
  }
}

/**
 * One wait for one joke: the first load, or a "new joke". `prepare` starts the pick once, during the beat;
 * `claim` lets only the first of the timer and the avatar click end the wait.
 */
export function createTurn() {
  let joke = null;
  let claimed = false;
  return {
    prepare(pick) {
      joke ??= pick();
      return joke;
    },
    claim() {
      if (claimed) return false;
      claimed = true;
      return true;
    },
  };
}

// `ui` is an object of the hook's state setters.
// Ends a turn: shows its joke and settles the UI into the "ready" state.
export async function tellJoke({ turn, pick, ui, schedule, cancel, mountedRef, setupTimeoutRef }) {
  if (!turn.claim()) return;
  const joke = await turn.prepare(pick);
  if (!mountedRef.current) return;
  if (joke) {
    ui.setCurrentJoke(joke);
    ui.setIsOneLiner(joke.isOneLiner);
    startTypewriter(joke.setup, ui.setSetupText, setupTimeoutRef, undefined, schedule, cancel);
    saveCachedJoke(joke);
  } else {
    ui.setCurrentJoke(null);
  }
  ui.setAvatarSrc(AVATAR_DEFAULT);
  ui.setIsLoading(false);
  ui.setThinkingText('');
  ui.setJokeLoaded(true);
}

export function revealPunchline({ currentJoke, ui, punchlineTimeoutRef, schedule, cancel }) {
  if (punchlineTimeoutRef.current) cancel(punchlineTimeoutRef.current);

  ui.setShowPunchline(true);

  const onPunchlineDone = () => {
    ui.setAvatarSrc(AVATAR_LOL);
    ui.setPunchlineLoaded(true);
  };

  // startTypewriter sets the full text immediately under reduced motion or when empty.
  startTypewriter(currentJoke?.punchline || '', ui.setPunchlineText, punchlineTimeoutRef, onPunchlineDone, schedule, cancel);

  const updatedJoke = { ...currentJoke, punchlineShown: true };
  ui.setCurrentJoke(updatedJoke);
  saveCachedJoke(updatedJoke);
}

export function resetForNewJoke({ ui, setupTimeoutRef, punchlineTimeoutRef, cancel }) {
  if (setupTimeoutRef.current) cancel(setupTimeoutRef.current);
  if (punchlineTimeoutRef.current) cancel(punchlineTimeoutRef.current);

  ui.setShowPunchline(false);
  ui.setSetupText('');
  ui.setPunchlineText('');
  ui.setAvatarError(false);
  ui.setJokeLoaded(false);
  ui.setPunchlineLoaded(false);
  clearCachedJoke();
  ui.setIsLoading(true);
  ui.setThinkingText('Thinking of a good one...');
  ui.setAvatarSrc(AVATAR_THINKING);
  ui.setCurrentJoke(null);
}

export function deriveFlags({ isLoading, jokeLoaded, setupText, currentJoke, showPunchline, isOneLiner }) {
  const setupComplete = !isLoading && jokeLoaded && setupText === currentJoke?.setup;
  return {
    setupComplete,
    showPunchlineBtn: setupComplete && !showPunchline && !isOneLiner,
    showNewJokeBtn: (setupComplete && isOneLiner) || (showPunchline && !isLoading),
  };
}
