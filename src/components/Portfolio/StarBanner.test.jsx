import React, { StrictMode } from 'react';
// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import StarBanner from './StarBanner';

const FACTS = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Star Trek Fan'];
let frames; // callbacks waiting for the next frame
let requested; // how many frames have been asked for
let media; // the reduced-motion query
let onScreen;

/** The longest step the strip takes in one frame: waiting with it costs the fewest frames. */
const LONG = 50;
/** Runs `count` frames `ms` apart. */
let now = 0;
const run = (count, ms = 16) => act(() => {
  for (let i = 0; i < count; i += 1) {
    now += ms;
    const due = [...frames.values()];
    frames.clear();
    due.forEach((callback) => callback(now));
  }
});
const shown = (container) => [...container.querySelectorAll('li[data-on]')];
const pause = () => screen.getByRole('button', { name: 'Pause highlights' });
const pointer = (target, type, x, y, timeStamp) => {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 });
  Object.defineProperties(event, { pointerId: { value: 1 }, pointerType: { value: 'mouse' }, timeStamp: { value: timeStamp ?? now } });
  fireEvent(target, event);
};
const at = (el) => el.style.transform.match(/translate3d\(([-\d.]+)px,\s*([-\d.]+)px/).slice(1).map(Number);

beforeEach(() => {
  let seed = 11; // the same bubbles every run
  vi.spyOn(Math, 'random').mockImplementation(() => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; });
  frames = new Map();
  requested = 0;
  vi.stubGlobal('requestAnimationFrame', (callback) => { requested += 1; frames.set(requested, callback); return requested; });
  vi.stubGlobal('cancelAnimationFrame', (id) => frames.delete(id));
  // Idle at once: without this the component waits 200 ms of real time in every test.
  vi.stubGlobal('requestIdleCallback', (callback) => window.setTimeout(callback, 0));
  vi.stubGlobal('cancelIdleCallback', (id) => window.clearTimeout(id));
  const listeners = new Set();
  media = {
    matches: false,
    addEventListener: (_, fn) => listeners.add(fn),
    removeEventListener: (_, fn) => listeners.delete(fn),
    set(value) { this.matches = value; listeners.forEach((fn) => fn()); },
  };
  vi.stubGlobal('matchMedia', () => media);
  vi.stubGlobal('IntersectionObserver', class { constructor(fn) { onScreen = (isIntersecting) => fn([{ isIntersecting }]); } observe() {} disconnect() {} });
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  const context = new Proxy({}, { get: (target, key) => target[key] ?? (() => {}), set: (target, key, value) => { target[key] = value; return true; } });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context);
  const size = (name, value) => vi.spyOn(HTMLElement.prototype, name, 'get').mockImplementation(value);
  size('offsetWidth', function width() { return this.tagName === 'LI' ? 120 : 40; });
  size('offsetHeight', () => 30);
  size('clientWidth', () => 1300);
  size('clientHeight', () => 112);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function start() {
  const view = render(<StrictMode><StarBanner insights={FACTS} /></StrictMode>);
  await waitFor(() => expect(pause()).toBeTruthy(), { timeout: 3000 });
  // The buttons show one step before the strip starts: frames run before that would move nothing.
  await waitFor(() => expect(frames.size).toBe(1), { timeout: 3000 });
  await run(40, LONG);
  return view;
}

describe('StarBanner', () => {
  it('renders nothing without insights', () => {
    const { container } = render(<StarBanner insights={[]} />);
    expect(container.firstChild).toBeNull();
  });

  it('is a static list in the server markup, with each fact once and no controls in reach', () => {
    const host = document.createElement('div');
    host.innerHTML = renderToString(<StarBanner insights={FACTS} />);
    expect([...host.querySelectorAll('li')].map((li) => li.textContent)).toEqual(FACTS);
    expect(host.querySelectorAll('ul').length).toBe(1);
    expect(host.querySelector('[data-controls]').hidden).toBe(true);
    expect(host.querySelector('[data-live]')).toBeNull();
  });

  it('floats some facts, keeps all of them in the list and swaps them over time', async () => {
    HTMLCanvasElement.prototype.getContext.mockReturnValue(null); // the drawing is not looked at, and is most of a frame
    const { container } = await start();
    expect(screen.getByRole('region', { name: 'Highlights' }).hasAttribute('data-live')).toBe(true);
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(FACTS);
    expect(container.querySelectorAll('li [tabindex], li[tabindex]').length).toBe(0);
    expect(shown(container).length).toBeGreaterThanOrEqual(5);
    const seen = new Set();
    for (let i = 0; i < 40 && seen.size < FACTS.length; i += 1) {
      await run(20, LONG);
      shown(container).forEach((li) => seen.add(li.textContent));
    }
    expect([...seen].sort()).toEqual([...FACTS].sort());
  });

  it('does not let one fact that has no room hold up the others, and still shows it', async () => {
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function width() {
      if (this.tagName !== 'LI') return 40;
      return this.textContent === 'Two' ? 1270 : 120;
    });
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(90); // too tall to stack
    const { container } = await start();
    await run(60);
    expect(shown(container).length).toBeGreaterThanOrEqual(5);
    let seen = false;
    // Looks every 0.4 s: a fact that room was made for can leave again after 0.65 s.
    for (let i = 0; i < 60 && !seen; i += 1) {
      await run(8, LONG);
      seen = shown(container).some((li) => li.textContent === 'Two');
    }
    expect(seen).toBe(true);
  });

  it('stops asking for frames while paused, offscreen or hidden', async () => {
    const { container } = await start();
    fireEvent.click(pause());
    expect(pause().getAttribute('aria-pressed')).toBe('true');
    const before = requested;
    const positions = shown(container).map((li) => li.style.transform);
    await run(30);
    expect(requested).toBe(before);
    expect(shown(container).map((li) => li.style.transform)).toEqual(positions);
    fireEvent.click(pause());
    expect(pause().getAttribute('aria-pressed')).toBe('false');
    await run(30);
    expect(shown(container).map((li) => li.style.transform)).not.toEqual(positions);

    act(() => onScreen(false));
    expect(frames.size).toBe(0);
    act(() => onScreen(true));
    expect(frames.size).toBe(1);
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    fireEvent(document, new Event('visibilitychange'));
    expect(frames.size).toBe(0);
    hidden.mockReturnValue(false);
    fireEvent(document, new Event('visibilitychange'));
    expect(frames.size).toBe(1);
  });

  it('pops on a click, flings on a drag and shakes', async () => {
    const { container } = await start();
    const region = screen.getByRole('region', { name: 'Highlights' });
    const [first, second] = shown(container);
    let [x, y] = at(first);
    pointer(first, 'pointerdown', x + 60, y + 15);
    pointer(first, 'pointerup', x + 60, y + 15);
    expect(first.hasAttribute('data-on')).toBe(false);
    await run(60);
    expect(shown(container).length).toBeGreaterThanOrEqual(5);

    [x, y] = at(second);
    pointer(second, 'pointerdown', x + 60, y + 15, 1000);
    pointer(region, 'pointermove', x + 100, y + 15, 1040);
    pointer(region, 'pointerup', x + 140, y + 15, 1060);
    expect(second.hasAttribute('data-on')).toBe(true);
    const from = at(second)[0];
    await run(6);
    expect(Math.abs(at(second)[0] - from)).toBeGreaterThan(20);

    pointer(second, 'pointerdown', 0, 0);
    pointer(region, 'pointercancel', 0, 0);
    pointer(region, 'pointermove', 300, 40);
    pointer(region, 'pointerleave', 300, 40);
    const before = shown(container).map((li) => li.style.transform);
    fireEvent.click(screen.getByRole('button', { name: 'Shake' }));
    await run(6);
    expect(shown(container).map((li) => li.style.transform)).not.toEqual(before);
    fireEvent.click(pause());
    expect(screen.getByRole('button', { name: 'Shake' }).disabled).toBe(true);
  });

  it('goes to warp when the Star Trek fact is popped, and follows the theme', async () => {
    const { container } = await start();
    let trek;
    for (let i = 0; i < 60 && !trek; i += 1) {
      await run(20, LONG);
      trek = shown(container).find((li) => li.textContent === 'Star Trek Fan');
    }
    const [x, y] = at(trek);
    pointer(trek, 'pointerdown', x + 60, y + 15);
    pointer(trek, 'pointerup', x + 60, y + 15);
    const region = screen.getByRole('region', { name: 'Highlights' });
    expect(region.hasAttribute('data-warp')).toBe(true);
    await run(120);
    expect(region.hasAttribute('data-warp')).toBe(false);
    await act(async () => { document.documentElement.classList.toggle('dark'); });
    document.documentElement.classList.remove('dark');
  });

  it('never starts the loop with reduced motion', async () => {
    media.matches = true;
    const { container } = render(<StarBanner insights={FACTS} />);
    await act(() => new Promise((resolve) => { setTimeout(resolve, 400); }));
    expect(requested).toBe(0);
    expect(container.querySelector('[data-live]')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Pause highlights' })).toBeNull();
  });

  it('follows a change of the reduced motion setting, and cleans up', async () => {
    vi.stubGlobal('requestIdleCallback', undefined); // as in Safari
    const { container, unmount } = await start();
    act(() => media.set(true));
    expect(frames.size).toBe(0);
    expect(container.querySelector('[data-live]')).toBeNull();
    expect([...container.querySelectorAll('li')].map((li) => li.getAttribute('style') || '')).toEqual(FACTS.map(() => ''));
    act(() => media.set(false));
    await waitFor(() => expect(frames.size).toBe(1));
    unmount();
    expect(frames.size).toBe(0);
  });
});
