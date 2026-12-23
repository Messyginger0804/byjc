import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import SiteLink from '@/components/Navigation/SiteLink';
import { restoreFocus, trapDialogFocus } from '@/lib/modalFocus';
import Socials from '../Socials/Index';
import ThemeToggle from './ThemeToggle';
import { externalNavItem, isActivePath, navItems } from './navItems';

/**
 * The full-screen menu behind the hamburger button, loaded by MobileNav on first use. Portaled to <body> so the
 * transformed, hide-on-scroll header cannot become its containing block. While `open` it locks body scroll, traps
 * focus and closes on Escape / link click; then it stays for its closing animation, inert.
 *
 * @param {object} props
 * @param {boolean} props.open
 * @param {() => void} props.onClose
 * @param {React.RefObject<HTMLElement>} props.toggleRef  Gets the focus back.
 * @param {string} props.pathname
 * @param {string} props.baseUrl
 */
export default function MobileMenu({ open, onClose, toggleRef, pathname, baseUrl }) {
    const overlayRef = useRef(null);

    useEffect(() => {
        if (!open) return undefined;
        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        document.documentElement.dataset.menuOpen = 'true';
        const toggle = toggleRef.current;
        // The links are still below their lines: scrolling to one would spoil the entrance.
        overlayRef.current?.querySelector('a')?.focus({ preventScroll: true });

        const onKeyDown = (event) => {
            if (event.key === 'Escape') onClose();
            else trapDialogFocus(event, overlayRef.current);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => {
            document.body.style.overflow = prevOverflow;
            delete document.documentElement.dataset.menuOpen;
            window.removeEventListener('keydown', onKeyDown);
            restoreFocus(toggle);
        };
    }, [open, onClose, toggleRef]);

    // Close when the viewport grows past the `md` breakpoint (the overlay is md:hidden).
    useEffect(() => {
        if (!open || typeof window.matchMedia !== 'function') return undefined;
        const mq = window.matchMedia('(min-width: 768px)');
        const onChange = (e) => {
            if (e.matches) onClose();
        };
        mq.addEventListener('change', onChange);
        return () => mq.removeEventListener('change', onChange);
    }, [open, onClose]);

    return createPortal(
        <div
            ref={overlayRef}
            role="dialog"
            aria-modal="true"
            aria-label="Site menu"
            data-closing={open ? undefined : ''}
            inert={!open}
            className="mobile-menu fixed inset-0 z-[110] flex flex-col overflow-y-auto overflow-x-hidden overscroll-contain bg-paper/95 px-6 pb-8 pt-5 text-dark backdrop-blur-2xl dark:bg-ink/95 dark:text-white md:hidden"
        >
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -bottom-24 -right-24 h-[26rem] w-[26rem] rounded-full opacity-70 blur-3xl"
                    style={{ background: 'radial-gradient(closest-side, rgb(139 92 246 / 0.28), rgb(107 155 255 / 0.12) 60%, transparent)' }}
                />
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -left-32 top-1/3 h-80 w-80 rounded-full opacity-60 blur-3xl"
                    style={{ background: 'radial-gradient(closest-side, rgb(107 155 255 / 0.22), transparent)' }}
                />
            </div>
            <div className="relative flex items-center justify-between">
                <span className="eyebrow">Menu</span>
                <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close menu"
                    className="flex h-11 w-11 items-center justify-center rounded-full glass text-2xl leading-none"
                >
                    <span aria-hidden="true">&times;</span>
                </button>
            </div>

            <nav id="mobile-nav" aria-label="Mobile" className="relative flex flex-1 flex-col justify-center py-6">
                <ul className="flex flex-col gap-3">
                    {navItems.map(({ label, path }, i) => {
                        const active = isActivePath(pathname, path);
                        return (
                            <li key={path} className={`overflow-hidden rounded-lg ${active ? 'bg-accent/10 dark:bg-accent-bright/10' : ''}`}>
                                <div className="mobile-menu-item" style={{ '--i': i }}>
                                    <SiteLink
                                        href={`${baseUrl}${path}`}
                                        onClick={onClose}
                                        aria-current={active ? 'page' : undefined}
                                        className={`block rounded-lg font-display text-[clamp(3.25rem,17vw,5.5rem)] font-bold leading-[1.05] tracking-[-0.035em] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent dark:focus-visible:ring-accent-bright dark:focus-visible:ring-inset ${
                                            active ? 'text-gradient' : 'text-dark hover:bg-dark/5 dark:text-white dark:hover:bg-white/10'
                                        }`}
                                    >
                                        {label}
                                    </SiteLink>
                                </div>
                            </li>
                        );
                    })}
                    <li className="overflow-hidden">
                        <div className="mobile-menu-item" style={{ '--i': navItems.length }}>
                            <a
                                href={externalNavItem.href}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={onClose}
                                className="block rounded-lg font-display text-[clamp(2rem,10vw,3.25rem)] font-bold leading-[1.15] tracking-[-0.03em] text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent dark:text-accent-bright dark:focus-visible:ring-accent-bright dark:focus-visible:ring-inset"
                            >
                                {externalNavItem.label} <span aria-hidden="true">&#8599;</span>
                                <span className="sr-only"> (DFW Software Consulting, opens in a new tab)</span>
                            </a>
                        </div>
                    </li>
                </ul>
            </nav>

            <div className="mobile-menu-foot relative flex flex-col gap-4 border-t border-dark/10 pt-5 dark:border-white/10">
                <div className="flex items-center justify-between">
                    <span className="eyebrow">Elsewhere</span>
                    <Socials />
                </div>
                <div className="flex items-center justify-between">
                    <span className="eyebrow">Theme</span>
                    <ThemeToggle />
                </div>
            </div>
        </div>,
        document.body,
    );
}
