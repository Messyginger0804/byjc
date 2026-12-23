import React from 'react';
// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

let mockPath = '/';
vi.mock('next/navigation', () => ({ usePathname: () => mockPath }));
// eslint-disable-next-line no-unused-vars
vi.mock('next/link', () => ({ default: ({ children, prefetch, ...props }) => <a {...props}>{children}</a> }));

import NavLinks from './NavLinks';

afterEach(cleanup);

/** The names of the links that hold the pill. */
const pills = (container) =>
  Array.from(container.querySelectorAll('a > span.absolute[aria-hidden="true"]')).map((pill) => pill.parentElement.textContent);

describe('NavLinks', () => {
  it('marks the current route and renders the pill only there', () => {
    mockPath = '/blogs/some-post';
    const { container, rerender } = render(<NavLinks baseUrl="https://x.dev" />);
    const blog = screen.getByRole('link', { name: 'Blog' });
    expect(blog.getAttribute('aria-current')).toBe('page');
    expect(blog.getAttribute('href')).toBe('https://x.dev/blogs');
    expect(screen.getByRole('link', { name: 'Home' }).getAttribute('aria-current')).toBeNull();
    expect(pills(container)).toEqual(['Blog']);

    mockPath = '/about';
    rerender(<NavLinks baseUrl="https://x.dev" />);
    expect(pills(container)).toEqual(['About']);
  });

  it('keeps every in-site link absolute, because / on about.byjc.dev is the About page', () => {
    mockPath = '/';
    render(<NavLinks baseUrl="https://x.dev" />);
    const hrefs = ['Home', 'About', 'Blog', 'Portfolio'].map((name) => screen.getByRole('link', { name }).getAttribute('href'));
    expect(hrefs).toEqual(['https://x.dev/', 'https://x.dev/about', 'https://x.dev/blogs', 'https://x.dev/portfolio']);
  });

  it('defaults baseUrl and handles an unknown route', () => {
    mockPath = '/nope';
    const { container } = render(<NavLinks />);
    expect(screen.getByRole('link', { name: 'About' }).getAttribute('href')).toBe('/about');
    expect(pills(container)).toEqual([]);
  });

  it('adds an external Work with me link that opens in a new tab and says so', () => {
    mockPath = '/';
    render(<NavLinks />);
    const link = screen.getByRole('link', { name: /Work with me/ });
    expect(link.getAttribute('href')).toBe('https://dfwsc.com');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
    expect(link.textContent).toContain('opens in a new tab');
  });
});
