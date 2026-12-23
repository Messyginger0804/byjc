import React from 'react';
// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import MotionProvider from './MotionProvider';
import ScrollProgress from './ScrollProgress';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.scrollY = 0;
});

const scrollPage = (y) => {
  Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: 2000 + window.innerHeight });
  window.scrollY = y;
  fireEvent.scroll(window);
};

describe('ScrollProgress', () => {
  it('is moved by script in a browser without scroll-driven animations', () => {
    // jsdom 31 reports scroll-driven animations as supported; state the capability instead of inheriting it.
    vi.stubGlobal('CSS', { supports: () => false });
    const { container } = render(<MotionProvider><ScrollProgress /></MotionProvider>);
    scrollPage(500);
    expect(container.firstChild.style.transform).toBe('scaleX(0.25)');
    scrollPage(2400);
    expect(container.firstChild.style.transform).toBe('scaleX(1)');
  });

  it('is left to CSS where the browser can do it', () => {
    vi.stubGlobal('CSS', { supports: () => true });
    const { container } = render(<MotionProvider><ScrollProgress /></MotionProvider>);
    scrollPage(500);
    expect(container.firstChild.style.transform).toBe('');
  });

  it('does nothing on a page without a bar', () => {
    render(<MotionProvider>x</MotionProvider>);
    expect(() => scrollPage(500)).not.toThrow();
  });
});
