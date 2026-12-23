import React from 'react';
// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, act, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

let mockPath = '/';
let mockCompact = false;
vi.mock('next/navigation', () => ({ usePathname: () => mockPath, useRouter: () => ({ push() {} }) }));
const dynamicOptions = vi.hoisted(() => ({ current: null }));
vi.mock('next/dynamic', () => ({
  default: (_loader, options) => {
    dynamicOptions.current = options;
    return () => <div data-testid="contact-form" />;
  },
}));
vi.mock('@/hooks/useScrollDirection', () => ({ useScrollDirection: () => ({ compact: mockCompact }) }));
vi.mock('@/components/Motion/Magnetic', () => ({ default: ({ children }) => <>{children}</> }));

import FloatingContactButton from './FloatingContactButton';

afterEach(() => {
  cleanup();
  mockPath = '/';
  mockCompact = false;
});

/** Opens the dialog and waits until it is ready: loaded on first use, and with the focus in it (effects run after it shows). */
async function openDialog() {
  const fab = screen.getByRole('button', { name: 'Get in touch' });
  fireEvent.click(fab);
  const dialog = await screen.findByRole('dialog', { name: 'Contact JC' });
  await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
  return { fab, dialog };
}

const label = () => screen.getByText('Get in touch').parentElement;

describe('FloatingContactButton', () => {
  it('renders nothing on /contact', () => {
    mockPath = '/contact';
    const { container } = render(<FloatingContactButton />);
    expect(container.firstChild).toBeNull();
  });

  it('is icon-only away from the top of the home page, expanded at the top of home', () => {
    mockPath = '/blogs';
    const { unmount } = render(<FloatingContactButton />);
    expect(label().className).toContain('max-w-0');
    expect(label().className).toContain('group-hover/cta:max-w-48');
    expect(label().className).toContain('group-focus-visible/cta:max-w-48');
    unmount();

    mockPath = '/';
    render(<FloatingContactButton />);
    expect(label().className).toContain('opacity-100');
    expect(label().className).not.toContain('max-w-0');

    mockCompact = true;
    cleanup();
    render(<FloatingContactButton />);
    expect(label().className).toContain('max-w-0');
    expect(label().className).toContain('opacity-0');
  });

  it('opens and closes the dialog, and the toggle buttons expose aria-pressed', async () => {
    render(<FloatingContactButton />);
    const fab = screen.getByRole('button', { name: 'Get in touch' });
    expect(fab.getAttribute('aria-expanded')).toBe('false');
    await openDialog();
    expect(fab.getAttribute('aria-expanded')).toBe('true');
    const message = screen.getByRole('button', { name: 'Send message' });
    const book = screen.getByRole('button', { name: 'Book time' });
    expect(message.getAttribute('aria-pressed')).toBe('true');
    expect(book.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('contact-form')).toBeTruthy();

    fireEvent.click(book);
    expect(book.getAttribute('aria-pressed')).toBe('true');
    expect(message.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByText('Open booking page')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Close contact dialog' }));
    expect(screen.queryByRole('dialog')).toBeNull();

    await openDialog();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('renders a skeleton placeholder while the contact form chunk loads', async () => {
    render(<FloatingContactButton />);
    await openDialog();
    const { container } = render(<>{dynamicOptions.current.loading()}</>);
    expect(container.querySelectorAll('.animate-pulse > div')).toHaveLength(5);
  });

  it('"Send a message instead" switches back to the form', async () => {
    render(<FloatingContactButton />);
    await openDialog();
    fireEvent.click(screen.getByRole('button', { name: 'Book time' }));
    expect(screen.queryByTestId('contact-form')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Send a message instead' }));
    expect(screen.getByTestId('contact-form')).toBeTruthy();
  });

  it('focuses the close button, wraps Tab focus inside the dialog, and restores focus on close', async () => {
    render(<FloatingContactButton />);
    const fab = screen.getByRole('button', { name: 'Get in touch' });
    fab.focus();
    const { dialog } = await openDialog();
    const close = screen.getByRole('button', { name: 'Close contact dialog' });
    expect(document.activeElement).toBe(close);

    const focusable = Array.from(dialog.querySelectorAll('a[href], button:not([disabled])'));
    focusable[focusable.length - 1].focus();
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    act(() => { window.dispatchEvent(tab); });
    expect(tab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(focusable[0]);
    expect(screen.getByRole('dialog')).toBeTruthy();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(document.activeElement).toBe(fab);
  });

  it('closes when the backdrop is clicked but not when the dialog body is clicked', async () => {
    render(<FloatingContactButton />);
    const { dialog } = await openDialog();
    fireEvent.click(dialog);
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.click(dialog.parentElement);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('locks body scroll while open and restores it on Escape', async () => {
    document.body.style.overflow = 'scroll';
    render(<FloatingContactButton />);
    await openDialog();
    expect(document.body.style.overflow).toBe('hidden');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(document.body.style.overflow).toBe('scroll');
    document.body.style.overflow = '';
  });
});
