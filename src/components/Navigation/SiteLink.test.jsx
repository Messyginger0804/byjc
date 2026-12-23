import React from 'react';
// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ children, prefetch, ...props }) => <a {...props} data-prefetch={String(prefetch)}>{children}</a>,
}));

import SiteLink from './SiteLink';

afterEach(cleanup);
const prefetch = () => screen.getByRole('link').dataset.prefetch;

describe('SiteLink', () => {
  it.each(['/', '/portfolio', 'https://www.byjc.dev/', 'https://www.byjc.dev/portfolio'])('waits for intent before it prefetches %s', (href) => {
    for (const intent of [fireEvent.mouseEnter, fireEvent.touchStart, (link) => act(() => link.focus())]) {
      render(<SiteLink href={href}>x</SiteLink>);
      expect(prefetch()).toBe('false');
      intent(screen.getByRole('link'));
      expect(prefetch()).toBe('null');
      cleanup();
    }
  });

  it.each(['/about', '/blogs', 'https://www.byjc.dev/about', '/portfolio-x'])('leaves %s to the default', (href) => {
    render(<SiteLink href={href} className="c" aria-current="page">x</SiteLink>);
    expect(prefetch()).toBe('undefined');
    expect(screen.getByRole('link').className).toBe('c');
    expect(screen.getByRole('link').getAttribute('aria-current')).toBe('page');
  });
});
