import React from 'react';
// @vitest-environment jsdom
import { act, cleanup, render, screen, fireEvent } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// eslint-disable-next-line no-unused-vars, @next/next/no-img-element
vi.mock('next/image', () => ({ default: ({ fill, unoptimized, alt = '', ...props }) => <img alt={alt} {...props} /> }));

import JokeSection from './JokeSection';

const DECK = '/api/jokes/deck/1';
const RANDOM = '/api/jokes/random';
const KEY = 'jc-joke-state';
const joke = (n) => ({ setup: `Setup ${n}`, punchline: `Punch ${n}`, isOneLiner: false });
const CARDS = [1, 2, 3, 4].map(joke);
const RANDOM_JOKE = joke('random');

const ok = (body) => Promise.resolve({ ok: true, json: async () => body });
let deckReply;
const calls = (url) => global.fetch.mock.calls.filter(([u]) => u === url).length;
const tick = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const shown = () => screen.getByRole('status').textContent;
const nextJoke = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'See Punchline!' }));
  fireEvent.click(screen.getByRole('button', { name: 'Get Another Joke!' }));
  await tick(2000);
};

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  // Reduced motion: text appears at once, so the timings below are the beat alone.
  window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
  deckReply = () => ok(CARDS);
  global.fetch = vi.fn((url) => (url === DECK ? deckReply() : ok(RANDOM_JOKE)));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('JokeSection deck', () => {
  it('asks for the deck during the beat and shows a card only when the beat ends', async () => {
    render(<JokeSection />);
    expect(calls(DECK)).toBe(1);
    await tick(1999);
    expect(shown()).toBe('');
    expect(screen.getByText('Click me to tell you a joke...')).toBeTruthy();
    await tick(1);
    expect(CARDS.map((card) => card.setup)).toContain(shown());
    expect(calls(RANDOM)).toBe(0);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('walks the deck without repeats and without asking again, keeping the beat', async () => {
    render(<JokeSection />);
    await tick(2000);
    const seen = [shown()];
    for (let i = 0; i < 3; i += 1) {
      fireEvent.click(screen.getByRole('button', { name: 'See Punchline!' }));
      fireEvent.click(screen.getByRole('button', { name: 'Get Another Joke!' }));
      await tick(1999);
      expect(shown()).toBe('');
      await tick(1);
      seen.push(shown());
    }
    expect(new Set(seen).size).toBe(4);
    // After the last card the deck is shuffled again, never repeating the card just shown.
    await nextJoke();
    expect(shown()).not.toBe(seen[3]);
    expect(CARDS.map((card) => card.setup)).toContain(shown());
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('starts two visits at different cards of the same deck', async () => {
    const first = [];
    for (const value of [0, 0.99]) {
      vi.spyOn(Math, 'random').mockReturnValue(value);
      localStorage.clear();
      render(<JokeSection />);
      await tick(2000);
      first.push(shown());
      cleanup();
    }
    expect(first[0]).not.toBe(first[1]);
  });

  it.each([
    ['fails', () => Promise.reject(new Error('offline'))],
    ['answers an error', () => Promise.resolve({ ok: false, json: async () => ({}) })],
    ['is empty', () => ok([])],
    ['is not a list', () => ok(null)],
  ])('falls back to one random joke inside the beat when the deck %s, and retries later', async (_, reply) => {
    deckReply = reply;
    render(<JokeSection />);
    await tick(1999);
    expect(calls(RANDOM)).toBe(1);
    expect(shown()).toBe('');
    await tick(1);
    expect(shown()).toBe(RANDOM_JOKE.setup);

    deckReply = () => ok(CARDS);
    await nextJoke();
    expect(calls(DECK)).toBe(2);
    expect(calls(RANDOM)).toBe(1);
    expect(CARDS.map((card) => card.setup)).toContain(shown());
  });

  it('does not follow a single random joke with the same joke from the deck', async () => {
    // At 0.99 the shuffle keeps the deck's order, so the first round starts with the joke just shown.
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    for (const card of CARDS.slice(0, 2)) {
      deckReply = () => ok([]);
      global.fetch = vi.fn((url) => (url === DECK ? deckReply() : ok(card)));
      localStorage.clear();
      render(<JokeSection />);
      await tick(2000);
      deckReply = () => ok(CARDS.slice(0, 2));
      await nextJoke();
      expect(shown()).not.toBe(card.setup);
      cleanup();
    }
  });

  it('asks for the next joke at the start of its beat, not at the end', async () => {
    deckReply = () => ok([]);
    render(<JokeSection />);
    await tick(2000);
    expect(calls(RANDOM)).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'See Punchline!' }));
    fireEvent.click(screen.getByRole('button', { name: 'Get Another Joke!' }));
    await tick(0);
    expect(calls(RANDOM)).toBe(2);
    expect(shown()).toBe('');
  });

  it('shows a joke when the beat ends even if the deck never answers, on each new joke too', async () => {
    deckReply = () => new Promise(() => {});
    render(<JokeSection />);
    for (let i = 0; i < 2; i += 1) {
      await tick(1999);
      expect(shown()).toBe('');
      await tick(1);
      expect(shown()).toBe(RANDOM_JOKE.setup);
      fireEvent.click(screen.getByRole('button', { name: 'See Punchline!' }));
      fireEvent.click(screen.getByRole('button', { name: 'Get Another Joke!' }));
    }
  });

  it('uses a deck that answers late for the next joke, without asking for it again', async () => {
    deckReply = () => new Promise((resolve) => { setTimeout(() => resolve(ok(CARDS)), 3000); });
    render(<JokeSection />);
    await tick(2000);
    expect(shown()).toBe(RANDOM_JOKE.setup);
    await tick(1000);
    await nextJoke();
    expect(CARDS.map((card) => card.setup)).toContain(shown());
    expect(calls(DECK)).toBe(1);
    expect(calls(RANDOM)).toBe(1);
  });

  it('gives up on a deck that never answers', async () => {
    global.fetch = vi.fn((url, options) => (url === DECK
      ? new Promise((_, reject) => { options?.signal?.addEventListener('abort', () => reject(new Error('aborted'))); })
      : ok(RANDOM_JOKE)));
    render(<JokeSection />);
    await tick(5000);
    expect(shown()).toBe(RANDOM_JOKE.setup);
    // The abandoned request is over, so the next joke asks for the deck again.
    await nextJoke();
    expect(calls(DECK)).toBe(2);
  });

  it('keeps a restored joke, and the next one is a different card', async () => {
    deckReply = () => ok(CARDS.slice(0, 2));
    for (const cached of CARDS.slice(0, 2)) {
      localStorage.setItem(KEY, JSON.stringify({ ...cached, punchlineShown: true }));
      render(<JokeSection />);
      await tick(2000);
      expect(shown()).toContain(cached.setup);
      expect(calls(RANDOM)).toBe(0);
      fireEvent.click(screen.getByRole('button', { name: 'Get Another Joke!' }));
      await tick(2000);
      expect(shown()).not.toContain(cached.setup);
      cleanup();
    }
  });

  it.each([
    ['a first visit', null],
    ['a restored joke', joke('cached')],
  ])('keeps the joke asked for by clicking the avatar on %s', async (_, cached) => {
    if (cached) localStorage.setItem(KEY, JSON.stringify(cached));
    render(<JokeSection />);
    fireEvent.click(screen.getByRole('button', { name: 'Tell me a joke' }));
    await tick(0);
    const told = shown();
    expect(CARDS.map((card) => card.setup)).toContain(told);
    await tick(3000);
    expect(shown()).toBe(told);
    expect(JSON.parse(localStorage.getItem(KEY)).setup).toBe(told);
  });
});
