import React from 'react';
// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import MotionProvider from './MotionProvider';
import { Reveal, Stagger, StaggerItem } from './index';

let observers;
beforeEach(() => {
  observers = [];
  window.IntersectionObserver = class {
    constructor(callback) { this.callback = callback; this.seen = new Set(); observers.push(this); }
    observe(el) { this.seen.add(el); }
    unobserve(el) { this.seen.delete(el); }
    disconnect() { this.seen.clear(); }
  };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const watched = (el) => observers.some((io) => io.seen.has(el));
/** Reports `el` as `ratio` visible, `height` pixels of it (jsdom's window is 768 px high). */
const scrollTo = (el, ratio, height = 10) => observers.filter((io) => io.seen.has(el)).forEach((io) => io.callback([
  { target: el, isIntersecting: ratio > 0, intersectionRatio: ratio, intersectionRect: { height } },
]));
const shown = (el) => el.hasAttribute('data-shown');

describe('entrances', () => {
  it('shows a Reveal once a fifth of it is on screen', () => {
    render(<MotionProvider><Reveal>r</Reveal></MotionProvider>);
    const el = screen.getByText('r');
    scrollTo(el, 0);
    scrollTo(el, 0.15);
    expect(shown(el)).toBe(false);
    scrollTo(el, 0.2);
    expect(shown(el)).toBe(true);
    expect(watched(el)).toBe(false);
  });

  it('shows a section too tall for that once it fills half the screen', () => {
    render(<MotionProvider><Reveal>r</Reveal></MotionProvider>);
    scrollTo(screen.getByText('r'), 0.05, 384);
    expect(shown(screen.getByText('r'))).toBe(true);
  });

  it('shows the items of a Stagger one after another, at any depth, but not those of an inner Stagger', () => {
    render(
      <MotionProvider>
        <Stagger data-testid="group" stagger={0.1} delay={0.2}>
          <StaggerItem>a</StaggerItem>
          <div><StaggerItem>b</StaggerItem></div>
          <Stagger><StaggerItem>inner</StaggerItem></Stagger>
          <StaggerItem>c</StaggerItem>
        </Stagger>
      </MotionProvider>,
    );
    scrollTo(screen.getByTestId('group'), 0.15);
    expect(['a', 'b', 'c'].map((text) => screen.getByText(text).style.animationDelay)).toEqual(['0.2s', '0.3s', '0.4s']);
    expect(['a', 'b', 'c'].every((text) => shown(screen.getByText(text)))).toBe(true);
    expect(shown(screen.getByText('inner'))).toBe(false);
  });

  it('also watches what is added later, and shows items added to a group that is already there', async () => {
    const page = (extra) => (
      <MotionProvider>
        <Stagger data-testid="group"><StaggerItem>a</StaggerItem>{extra && <StaggerItem>late item</StaggerItem>}</Stagger>
        {extra && <section><Reveal>late</Reveal></section>}
      </MotionProvider>
    );
    const { rerender } = render(page(false));
    scrollTo(screen.getByTestId('group'), 1);
    rerender(page(true));
    await waitFor(() => expect(shown(screen.getByText('late item'))).toBe(true));
    expect(shown(screen.getByText('late'))).toBe(false);
    scrollTo(screen.getByText('late'), 1);
    expect(shown(screen.getByText('late'))).toBe(true);
  });

  it('starts without errors in StrictMode and stops everything when it goes', () => {
    const { unmount } = render(<React.StrictMode><MotionProvider><Reveal>r</Reveal></MotionProvider></React.StrictMode>);
    const el = screen.getByText('r');
    expect(watched(el)).toBe(true);
    unmount();
    expect(watched(el)).toBe(false);
  });

  it('cancels the timer of the head script that would show everything', () => {
    const late = vi.fn();
    vi.useFakeTimers();
    window.__motionTimer = window.setTimeout(late, 4000);
    render(<MotionProvider>x</MotionProvider>);
    vi.advanceTimersByTime(5000);
    expect(late).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});
