import React from 'react';
// @vitest-environment jsdom
import { renderToString } from 'react-dom/server';
import { hydrateRoot } from 'react-dom/client';
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

// Vercel can regenerate the home page for the path `/index`, so the server render sees `/index`
// while the browser hydrates on `/`. Layout components must produce the same markup for both.
let mockPath = '/';
vi.mock('next/navigation', () => ({ usePathname: () => mockPath }));
vi.mock('next/link', () => ({ default: ({ children, ...props }) => <a {...props}>{children}</a> }));
vi.mock('next/dynamic', () => ({ default: () => () => <div /> }));
vi.mock('@/hooks/useScrollDirection', () => ({ useScrollDirection: () => ({ compact: false }) }));
vi.mock('@/components/Motion/Magnetic', () => ({ default: ({ children }) => <>{children}</> }));
vi.mock('./ThemeToggle', () => ({ default: () => <button type="button">Theme</button> }));
vi.mock('../Socials/Index', () => ({ default: () => <ul><li>Socials</li></ul> }));
vi.mock('motion/react', async (orig) => ({
  ...(await orig()),
  m: {
    // eslint-disable-next-line no-unused-vars
    span: ({ layoutId, transition, ...props }) => <span {...props} />,
    // eslint-disable-next-line no-unused-vars
    div: ({ initial, animate, exit, transition, ...props }) => <div {...props} />,
  },
}));

import NavLinks from './NavLinks';
import MobileNav from './MobileNav';
import FloatingContactButton from '../Contact/FloatingContactButton';

const originalError = console.error;
afterEach(() => {
  console.error = originalError;
  mockPath = '/';
  document.body.innerHTML = '';
});

async function hydrationProblems(Component) {
  mockPath = '/index';
  const html = renderToString(<Component />);
  const container = document.createElement('div');
  container.innerHTML = html;
  document.body.appendChild(container);

  const problems = [];
  console.error = (...args) => problems.push(args.map(String).join(' '));
  mockPath = '/';
  let root;
  await act(async () => {
    root = hydrateRoot(container, <Component />, { onRecoverableError: (error) => problems.push(String(error?.message ?? error)) });
  });
  await act(async () => root.unmount());
  return problems;
}

describe.each([
  ['NavLinks', NavLinks],
  ['FloatingContactButton', FloatingContactButton],
])('%s hydrating on / after a server render for /index', (_name, Component) => {
  // Regression cases: both render path-dependent markup on first render, so they fail without normalizePathname.
  it('reports no hydration error', async () => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    expect(await hydrationProblems(Component)).toEqual([]);
  });
});

describe('MobileNav hydrating on / after a server render for /index', () => {
  // Guard only, not a regression case: this passes with or without normalizePathname because the closed menu
  // renders nothing path-dependent. It holds only while that stays true; MobileNav uses the helper so the
  // three components stay consistent, and this test would start to bite if the closed markup ever read the path.
  it('reports no hydration error while the menu is closed', async () => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    expect(await hydrationProblems(MobileNav)).toEqual([]);
  });
});
