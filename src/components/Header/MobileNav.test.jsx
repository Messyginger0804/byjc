import React from 'react';
// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';

let mockPath = '/';
vi.mock('next/navigation', () => ({ usePathname: () => mockPath }));
vi.mock('next/link', () => ({
    // eslint-disable-next-line no-unused-vars
    default: ({ children, onClick, prefetch, ...props }) => (
        <a {...props} onClick={(e) => { e.preventDefault(); onClick?.(e); }}>{children}</a>
    ),
}));
vi.mock('./ThemeToggle', () => ({ default: () => <button type="button">Theme</button> }));
vi.mock('../Socials/Index', () => ({ default: () => <ul><li>Socials</li></ul> }));

import MobileNav from './MobileNav';

afterEach(() => {
    cleanup();
    mockPath = '/';
    document.body.style.overflow = '';
});

/** Opens the menu and waits until it is ready: loaded on first use, and with the focus in it (effects run after it shows). */
async function openMenu() {
    const toggle = screen.getByRole('button', { name: 'Hamburger Menu' });
    fireEvent.click(toggle);
    const dialog = await screen.findByRole('dialog', { name: 'Site menu' });
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    return { toggle, dialog };
}

describe('MobileNav', () => {
    it('does not render focusable navigation content while closed', () => {
        render(<MobileNav />);

        expect(screen.getByRole('button', { name: 'Hamburger Menu' }).getAttribute('aria-expanded')).toBe('false');
        expect(screen.queryByRole('navigation')).toBeNull();
    });

    it('exposes an accessible navigation landmark when opened', async () => {
        const { container } = render(<MobileNav />);
        await openMenu();

        expect(screen.getByRole('navigation')).toBeTruthy();
        // jsdom has no canvas implementation, so color contrast belongs in browser CI.
        expect((await axe(container, { rules: { 'color-contrast': { enabled: false } } })).violations).toEqual([]);
    });

    it('has no axe violations in the portaled open overlay', async () => {
        render(<MobileNav />);
        const { dialog } = await openMenu();
        expect(dialog.parentElement).toBe(document.body);
        const results = await axe(document.body, { rules: { 'color-contrast': { enabled: false } } });
        expect(results.violations).toEqual([]);
    });

    it('locks body scroll when open and restores it on close', async () => {
        document.body.style.overflow = 'auto';
        render(<MobileNav />);
        const { toggle } = await openMenu();
        expect(toggle.getAttribute('aria-expanded')).toBe('true');
        expect(document.body.style.overflow).toBe('hidden');
        fireEvent.click(screen.getByRole('button', { name: 'Close menu' }));
        expect(document.body.style.overflow).toBe('auto');
        expect(toggle.getAttribute('aria-expanded')).toBe('false');
    });

    it('closes on Escape and returns focus to the toggle', async () => {
        render(<MobileNav />);
        const { toggle } = await openMenu();
        act(() => {
            fireEvent.keyDown(window, { key: 'Escape' });
        });
        expect(toggle.getAttribute('aria-expanded')).toBe('false');
        expect(document.body.style.overflow).toBe('');
        expect(document.activeElement).toBe(toggle);
    });

    it('wraps focus with Tab from the last control and Shift+Tab from the first, without closing', async () => {
        render(<MobileNav />);
        const { toggle, dialog } = await openMenu();
        const focusable = Array.from(dialog.querySelectorAll('a[href], button:not([disabled])'));
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        expect(first).not.toBe(last);

        last.focus();
        const forward = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
        act(() => { window.dispatchEvent(forward); });
        expect(forward.defaultPrevented).toBe(true);
        expect(document.activeElement).toBe(first);

        const backward = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true });
        act(() => { window.dispatchEvent(backward); });
        expect(backward.defaultPrevented).toBe(true);
        expect(document.activeElement).toBe(last);
        expect(toggle.getAttribute('aria-expanded')).toBe('true');
    });

    it('closes when the route changes while open', async () => {
        const { rerender } = render(<MobileNav />);
        const { toggle } = await openMenu();
        expect(toggle.getAttribute('aria-expanded')).toBe('true');
        mockPath = '/about';
        rerender(<MobileNav />);
        expect(toggle.getAttribute('aria-expanded')).toBe('false');
    });

    it('closes when a link is clicked, uses baseUrl, and focuses the first link on open', async () => {
        mockPath = '/about';
        render(<MobileNav baseUrl="https://x.dev" />);
        const { toggle } = await openMenu();
        expect(document.activeElement.textContent).toBe('Home');
        expect(screen.getByRole('link', { name: 'About' }).getAttribute('aria-current')).toBe('page');
        expect(screen.getByRole('link', { name: 'Home' }).getAttribute('aria-current')).toBeNull();
        const blog = screen.getByRole('link', { name: 'Blog' });
        expect(blog.getAttribute('href')).toBe('https://x.dev/blogs');
        fireEvent.click(blog);
        expect(toggle.getAttribute('aria-expanded')).toBe('false');
    });

    it('toggle button closes an open menu', async () => {
        render(<MobileNav />);
        const { toggle } = await openMenu();
        fireEvent.click(toggle);
        expect(toggle.getAttribute('aria-expanded')).toBe('false');
    });

    it('lists Work with me as an external link to DFWSC in the open menu', async () => {
        render(<MobileNav />);
        await openMenu();
        const link = screen.getByRole('link', { name: /Work with me/ });
        expect(link.getAttribute('href')).toBe('https://dfwsc.com');
        expect(link.getAttribute('target')).toBe('_blank');
        expect(link.textContent).toContain('opens in a new tab');
    });

    it('closes when the viewport grows past the md breakpoint, but ignores changes that stay narrow', async () => {
        let listener;
        const removeEventListener = vi.fn();
        const original = window.matchMedia;
        window.matchMedia = vi.fn(() => ({
            matches: false,
            addEventListener: (_type, fn) => { listener = fn; },
            removeEventListener,
        }));
        try {
            render(<MobileNav />);
            const { toggle } = await openMenu();
            expect(window.matchMedia).toHaveBeenCalledWith('(min-width: 768px)');

            act(() => { listener({ matches: false }); });
            expect(toggle.getAttribute('aria-expanded')).toBe('true');

            act(() => { listener({ matches: true }); });
            expect(toggle.getAttribute('aria-expanded')).toBe('false');
            expect(removeEventListener).toHaveBeenCalledWith('change', listener);
        } finally {
            window.matchMedia = original;
        }
    });

    it('restores the previous body overflow and clears the menu-open flag on close', async () => {
        document.body.style.overflow = 'scroll';
        render(<MobileNav />);
        await openMenu();
        expect(document.body.style.overflow).toBe('hidden');
        expect(document.documentElement.dataset.menuOpen).toBe('true');
        fireEvent.click(screen.getByRole('button', { name: 'Close menu' }));
        expect(document.documentElement.dataset.menuOpen).toBeUndefined();
        expect(document.body.style.overflow).toBe('scroll');
        document.body.style.overflow = '';
    });

    it('opens with reduced motion and still renders every link and control', async () => {
        const original = window.matchMedia;
        window.matchMedia = (query) => ({ matches: query.includes('reduce'), addEventListener() {}, removeEventListener() {} });
        try {
            render(<MobileNav />);
            await openMenu();
            expect(screen.getByRole('link', { name: 'About' })).toBeTruthy();
            expect(screen.getByRole('button', { name: 'Theme' })).toBeTruthy();
        } finally {
            window.matchMedia = original;
        }
    });
});
