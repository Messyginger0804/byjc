import React from 'react';
// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The dialog's code is held back until a test lets it arrive or fail.
let mockPath = '/';
const push = vi.fn();
vi.mock('next/navigation', () => ({ usePathname: () => mockPath, useRouter: () => ({ push }) }));
vi.mock('./ContactForm', () => ({ default: () => null }));
vi.mock('@/hooks/useScrollDirection', () => ({ useScrollDirection: () => ({ compact: false }) }));
vi.mock('@/components/Motion/Magnetic', () => ({ default: ({ children }) => <>{children}</> }));

let FloatingContactButton;
let arrive;
let fail;

beforeEach(async () => {
  vi.resetModules();
  push.mockClear();
  const held = new Promise((resolve, reject) => {
    arrive = () => resolve({ default: () => <div role="dialog" aria-label="Contact JC" /> });
    fail = () => reject(new Error('chunk'));
  });
  held.catch(() => {});
  vi.doMock('./ContactDialog', () => held);
  ({ default: FloatingContactButton } = await import('./FloatingContactButton'));
});

afterEach(() => {
  cleanup();
  mockPath = '/';
});

const fab = () => screen.getByRole('button', { name: 'Get in touch' });
const settle = (action) => act(async () => {
  action();
  // The import settles a few turns after its promise does.
  await new Promise((resolve) => { setTimeout(resolve, 20); });
});

/** A click on an in-app link, before the new route is there. */
function followLink(attributes = { href: '/blogs' }, init) {
  const link = document.createElement('a');
  for (const [name, value] of Object.entries(attributes)) link.setAttribute(name, value);
  link.addEventListener('click', (event) => event.preventDefault());
  document.body.append(link);
  fireEvent.click(link, init);
  link.remove();
}

const cancels = [
  ['Escape', () => fireEvent.keyDown(window, { key: 'Escape' })],
  ['a second click', () => fireEvent.click(fab())],
  ['following a link', () => followLink()],
  ['a route change', (rerender) => { mockPath = '/blogs'; rerender(<FloatingContactButton />); }],
];

describe('FloatingContactButton while the dialog is still loading', () => {
  describe.each(cancels)('cancelled by %s', (_name, cancel) => {
    it('is no longer busy and opens nothing when the code arrives', async () => {
      const { rerender } = render(<FloatingContactButton />);
      fireEvent.click(fab());
      expect(fab().getAttribute('aria-busy')).toBe('true');
      cancel(rerender);
      expect(fab().getAttribute('aria-busy')).toBe('false');
      await settle(arrive);
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(fab().getAttribute('aria-expanded')).toBe('false');
    });

    it('does not go to the contact page when the code fails', async () => {
      const { rerender } = render(<FloatingContactButton />);
      fireEvent.click(fab());
      cancel(rerender);
      await settle(fail);
      expect(push).not.toHaveBeenCalled();
    });
  });

  it.each([
    ['opens in a new tab', { href: '/blogs', target: '_blank' }, {}],
    ['is opened with Ctrl', { href: '/blogs' }, { ctrlKey: true }],
    ['points within the page', { href: '#top' }, {}],
    ['dials a number', { href: 'tel:555' }, {}],
  ])('keeps waiting when the link %s', async (_name, attributes, init) => {
    render(<FloatingContactButton />);
    fireEvent.click(fab());
    followLink(attributes, init);
    await settle(arrive);
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('opens nothing over the contact page', async () => {
    const { rerender, container } = render(<FloatingContactButton />);
    fireEvent.click(fab());
    mockPath = '/contact';
    rerender(<FloatingContactButton />);
    await settle(arrive);
    expect(container.firstChild).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('does nothing when the code fails after the button has left the page', async () => {
    const { unmount } = render(<FloatingContactButton />);
    fireEvent.click(fab());
    unmount();
    await settle(fail);
    expect(push).not.toHaveBeenCalled();
  });

  it('opens when asked for again after a cancel', async () => {
    render(<FloatingContactButton />);
    fireEvent.click(fab());
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.click(fab());
    await settle(arrive);
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('still goes to the contact page when the newest request fails', async () => {
    render(<FloatingContactButton />);
    fireEvent.click(fab());
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.click(fab());
    await settle(fail);
    expect(push.mock.calls).toEqual([['/contact']]);
  });
});
