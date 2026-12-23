'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { normalizePathname } from '@/lib/routePath';
import { useCancelWhilePending } from '@/hooks/useCancelWhilePending';

const loadMenu = () => import('./MobileMenu');
// Warms the menu's code as soon as a finger or a pointer touches the button. A failure is dealt with on click.
const preload = () => { loadMenu().catch(() => {}); };

const CLOSING_MS = 550; // .mobile-menu in globals.css

/**
 * Hamburger button. The full-screen menu itself (MobileMenu.jsx) is loaded on first use.
 */
export default function MobileNav({ baseUrl = '' }) {
    const [open, setOpen] = useState(false);
    // In the page while open and during the closing animation.
    const [present, setPresent] = useState(false);
    const [Menu, setMenu] = useState(null);
    const [openPath, setOpenPath] = useState(null);
    const toggleRef = useRef(null);
    // Number of the latest open request. An older one, or one given up, is ignored when its code arrives or fails.
    const request = useRef(0);
    const pathname = normalizePathname(usePathname());

    // Browser Back/Forward keeps this component mounted: close the menu when the route changes.
    if (openPath !== pathname) {
        setOpenPath(pathname);
        if (open) setOpen(false);
    }

    // A request belongs to the page it was made on.
    useEffect(() => () => { request.current += 1; }, [pathname]);

    const close = useCallback(() => {
        request.current += 1;
        setOpen(false);
    }, []);
    const openMenu = () => {
        setOpen(true);
        setPresent(true);
        const mine = ++request.current;
        loadMenu().then(
            (mod) => {
                if (mine === request.current) setMenu(() => mod.default);
            },
            () => {
                if (mine !== request.current) return;
                // Offline, or a new version was deployed: the footer has the same links, and the next tap tries again.
                setOpen(false);
                document.querySelector('footer nav')?.scrollIntoView();
            },
        );
    };

    useEffect(() => {
        if (open || !present) return undefined;
        const still = !Menu || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        const timer = setTimeout(() => setPresent(false), still ? 0 : CLOSING_MS);
        return () => clearTimeout(timer);
    }, [open, present, Menu]);

    // Until the menu is there to handle Escape itself.
    const pending = open && !Menu;
    useCancelWhilePending(pending, close);

    const expanded = open && Boolean(Menu);

    return (
        <>
            <button
                ref={toggleRef}
                type="button"
                className="relative flex h-11 w-11 items-center justify-center rounded-full glass focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:focus-visible:ring-accent-bright md:hidden"
                onClick={open ? close : openMenu}
                onPointerEnter={preload}
                onFocus={preload}
                aria-label="Hamburger Menu"
                aria-expanded={expanded}
                aria-controls={expanded ? 'mobile-nav' : undefined}
                aria-busy={pending}
            >
                <span aria-hidden="true" className="relative block h-3 w-5">
                    <span className="absolute left-0 top-0 h-0.5 w-full rounded bg-dark dark:bg-white" />
                    <span className="absolute bottom-0 left-0 h-0.5 w-3 rounded bg-dark dark:bg-white" />
                </span>
            </button>
            {Menu && present && <Menu open={open} onClose={close} toggleRef={toggleRef} pathname={pathname} baseUrl={baseUrl} />}
        </>
    );
}
