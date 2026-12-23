import React from 'react';
// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The menu's code is held back until a test lets it arrive or fail.
let mockPath = '/about';
vi.mock('next/navigation', () => ({ usePathname: () => mockPath }));

let MobileNav;
let arrive;
let fail;
let scrolled;

beforeEach(async () => {
    vi.resetModules();
    const held = new Promise((resolve, reject) => {
        arrive = () => resolve({ default: ({ open }) => (open ? <div role="dialog" aria-label="Site menu" /> : null) });
        fail = () => reject(new Error('chunk'));
    });
    held.catch(() => {});
    vi.doMock('./MobileMenu', () => held);
    ({ default: MobileNav } = await import('./MobileNav'));
    scrolled = vi.fn();
    const footer = document.createElement('footer');
    footer.innerHTML = '<nav></nav>';
    footer.firstChild.scrollIntoView = scrolled;
    document.body.append(footer);
});

afterEach(() => {
    cleanup();
    mockPath = '/about';
    document.querySelector('footer')?.remove();
});

const toggle = () => screen.getByRole('button', { name: 'Hamburger Menu' });
const settle = (action) => act(async () => {
    action();
    // The import settles a few turns after its promise does.
    await new Promise((resolve) => { setTimeout(resolve, 20); });
});

/** A tap on an in-app link, before the new route is there. */
function followLink() {
    const link = document.createElement('a');
    link.href = '/blogs';
    link.addEventListener('click', (event) => event.preventDefault());
    document.body.append(link);
    fireEvent.click(link);
    link.remove();
}

const cancels = [
    ['Escape', () => fireEvent.keyDown(window, { key: 'Escape' })],
    ['a second tap', () => fireEvent.click(toggle())],
    ['following a link', () => followLink()],
    ['a route change', (rerender) => { mockPath = '/blogs'; rerender(<MobileNav />); }],
];

describe('MobileNav while the menu is still loading', () => {
    describe.each(cancels)('cancelled by %s', (_name, cancel) => {
        it('is no longer busy and opens nothing when the code arrives', async () => {
            const { rerender } = render(<MobileNav />);
            fireEvent.click(toggle());
            expect(toggle().getAttribute('aria-busy')).toBe('true');
            cancel(rerender);
            expect(toggle().getAttribute('aria-busy')).toBe('false');
            await settle(arrive);
            expect(screen.queryByRole('dialog')).toBeNull();
            expect(toggle().getAttribute('aria-expanded')).toBe('false');
        });

        it('does not scroll to the footer when the code fails', async () => {
            const { rerender } = render(<MobileNav />);
            fireEvent.click(toggle());
            cancel(rerender);
            await settle(fail);
            expect(scrolled).not.toHaveBeenCalled();
        });
    });

    it('does nothing when the code fails after the button has left the page', async () => {
        const { unmount } = render(<MobileNav />);
        fireEvent.click(toggle());
        unmount();
        await settle(fail);
        expect(scrolled).not.toHaveBeenCalled();
    });

    it('opens when asked for again after a cancel', async () => {
        render(<MobileNav />);
        fireEvent.click(toggle());
        fireEvent.click(toggle());
        fireEvent.click(toggle());
        await settle(arrive);
        expect(screen.getByRole('dialog')).toBeTruthy();
    });

    it('still goes to the footer when the newest request fails', async () => {
        render(<MobileNav />);
        fireEvent.click(toggle());
        fireEvent.click(toggle());
        fireEvent.click(toggle());
        await settle(fail);
        expect(scrolled).toHaveBeenCalledTimes(1);
    });
});
