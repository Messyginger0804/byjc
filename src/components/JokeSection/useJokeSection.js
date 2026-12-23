'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { AVATAR_THINKING } from './constants';
import { runInitialLoad } from './initialLoad';
import { createJokeDeck } from './jokeDeck';
import { pickJoke, createTurn, tellJoke, revealPunchline, resetForNewJoke, deriveFlags } from './jokeActions';
import { loadCachedJoke } from './jokeStorage';

function useJokeTimers() {
  const setupTimeoutRef = useRef(null);
  const punchlineTimeoutRef = useRef(null);
  const mountedRef = useRef(false);
  const timersRef = useRef(new Set());

  // Every timer goes through here so unmount can clear all of them.
  const schedule = useCallback((fn, ms) => {
    const id = setTimeout(() => {
      timersRef.current.delete(id);
      if (mountedRef.current) fn();
    }, ms);
    timersRef.current.add(id);
    return id;
  }, []);

  // Cancel a pending timer and drop it from the registry.
  const cancel = useCallback((id) => {
    clearTimeout(id);
    timersRef.current.delete(id);
  }, []);

  return { setupTimeoutRef, punchlineTimeoutRef, mountedRef, timersRef, schedule, cancel };
}

// The deck, the turn being waited for, and the two ways a turn gets its joke and ends.
function useJokeTurns({ ui, schedule, cancel, mountedRef, setupTimeoutRef }) {
  const turnRef = useRef(null);
  const deck = useMemo(() => createJokeDeck({ schedule, cancel }), [schedule, cancel]);
  const pick = useCallback(() => pickJoke(deck, mountedRef), [deck, mountedRef]);
  const finish = useCallback(
    (turn) => tellJoke({ turn, pick, ui, schedule, cancel, mountedRef, setupTimeoutRef }),
    [pick, ui, schedule, cancel, mountedRef, setupTimeoutRef],
  );

  const begin = useCallback(() => {
    turnRef.current = createTurn();
    return turnRef.current;
  }, []);
  // The avatar click: ends the current turn without waiting out its beat.
  const skip = () => finish(turnRef.current);

  return { deck, pick, finish, begin, skip };
}

function useInitialLoad({ ui, turns, schedule, cancel, mountedRef, setupTimeoutRef, timersRef }) {
  const { deck, pick, finish, begin } = turns;

  useEffect(() => {
    const cached = loadCachedJoke();

    mountedRef.current = true;
    const timers = timersRef.current;

    // The joke is fetched while the visitor waits. A restored joke needs only the deck, for the next one.
    const turn = begin();
    if (cached) {
      deck.avoid(cached.setup);
      deck.load();
    } else {
      turn.prepare(pick);
    }

    runInitialLoad({ cached, ui, schedule, cancel, turn, finish, mountedRef, setupTimeoutRef });

    return () => {
      mountedRef.current = false;
      timers.forEach(clearTimeout);
      timers.clear();
    };
  }, [ui, deck, pick, finish, begin, schedule, cancel, mountedRef, setupTimeoutRef, timersRef]);
}

export function useJokeSection() {
  const [currentJoke, setCurrentJoke] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [setupText, setSetupText] = useState('');
  const [punchlineText, setPunchlineText] = useState('');
  const [showPunchline, setShowPunchline] = useState(false);
  const [avatarSrc, setAvatarSrc] = useState(AVATAR_THINKING);
  const [avatarError, setAvatarError] = useState(false);
  const [, setThinkingText] = useState('Thinking of a good one...');
  const [isOneLiner, setIsOneLiner] = useState(false);
  const [jokeLoaded, setJokeLoaded] = useState(false);
  const [punchlineLoaded, setPunchlineLoaded] = useState(false);

  const { setupTimeoutRef, punchlineTimeoutRef, mountedRef, timersRef, schedule, cancel } = useJokeTimers();

  const ui = useMemo(() => ({
    setCurrentJoke, setIsOneLiner, setSetupText, setPunchlineText, setShowPunchline,
    setAvatarSrc, setAvatarError, setJokeLoaded, setPunchlineLoaded, setIsLoading, setThinkingText,
  }), []);

  const turns = useJokeTurns({ ui, schedule, cancel, mountedRef, setupTimeoutRef });

  useInitialLoad({ ui, turns, schedule, cancel, mountedRef, setupTimeoutRef, timersRef });

  const { setupComplete, showPunchlineBtn, showNewJokeBtn } = deriveFlags({
    isLoading, jokeLoaded, setupText, currentJoke, showPunchline, isOneLiner,
  });

  const handleShowPunchline = () => revealPunchline({ currentJoke, ui, punchlineTimeoutRef, schedule, cancel });

  const handleNewJoke = () => {
    resetForNewJoke({ ui, setupTimeoutRef, punchlineTimeoutRef, cancel });
    const turn = turns.begin();
    turn.prepare(turns.pick);
    schedule(() => turns.finish(turn), 2000);
  };

  return {
    currentJoke,
    isLoading,
    setupText,
    punchlineText,
    showPunchline,
    avatarSrc,
    avatarError,
    setAvatarError,
    punchlineLoaded,
    setupComplete,
    showPunchlineBtn,
    showNewJokeBtn,
    handleShowPunchline,
    handleNewJoke,
    handleTellJoke: turns.skip,
  };
}
