'use client'

import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';

const navButton =
    "grid h-12 w-12 shrink-0 place-items-center rounded-full glass text-2xl text-dark dark:text-[#e8e9ee] transition-all duration-300 hover:bg-accent hover:text-white dark:hover:bg-accent-bright dark:hover:text-ink active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:focus-visible:ring-accent-bright focus-visible:ring-offset-2 focus-visible:ring-offset-paper dark:focus-visible:ring-offset-ink";

const Arrow = ({ path }) => (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor"><path d={path} /></svg>
);

const SETTLED_MS = 120;
const noopSubscribe = () => () => {};
const useIsClient = () => useSyncExternalStore(noopSubscribe, () => true, () => false);

/** All text of a slide, with a space between its elements (textContent would run them together). */
const textOf = (slide) => {
    const walker = document.createTreeWalker(slide, NodeFilter.SHOW_TEXT);
    const parts = [];
    while (walker.nextNode()) parts.push(walker.currentNode.data);
    return parts.join(' ').replace(/\s+/g, ' ').trim();
};

/**
 * Carousel on a scroll-snap list: buttons and arrow keys scroll it, and it can be swiped. The server HTML holds the
 * first slide; the others are filled in on the client. All but the current slide are inert.
 */
function SlideShow({ items, renderItem, label = 'Portfolio slideshow' }) {
    const [active, setActive] = useState(0);
    // Read out by screen readers. Empty until the first change, so that a page load announces nothing.
    const [announcement, setAnnouncement] = useState('');
    const isClient = useIsClient();
    const regionRef = useRef(null);
    const trackRef = useRef(null);
    const settled = useRef(0);
    const count = items?.length ?? 0;

    useEffect(() => () => clearTimeout(settled.current), []);

    if (!count) return null;

    const select = (index) => {
        if (index === active) return;
        const track = trackRef.current;
        // The focused link inside the leaving slide is about to become inert: keep focus in the carousel.
        if (track.contains(document.activeElement)) regionRef.current.focus({ preventScroll: true });
        setActive(index);
        setAnnouncement(`${index + 1} of ${count}: ${textOf(track.children[index])}`);
    };

    const go = (step) => {
        const next = (active + step + count) % count;
        const track = trackRef.current;
        select(next);
        // From one end to the other it jumps, rather than run past every slide.
        const smooth = next === active + step && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        track.scrollTo?.({ left: next * track.clientWidth, behavior: smooth ? 'smooth' : 'instant' });
    };

    // After a swipe, once the list has come to rest.
    const onScroll = () => {
        clearTimeout(settled.current);
        settled.current = setTimeout(() => {
            const track = trackRef.current;
            if (track?.clientWidth) select(Math.min(count - 1, Math.round(track.scrollLeft / track.clientWidth)));
        }, SETTLED_MS);
    };

    const onKeyDown = (event) => {
        const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
        if (!step) return;
        event.preventDefault();
        go(step);
    };

    return (
        <div
            ref={regionRef}
            className="mx-auto w-full max-w-md rounded-3xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:focus-visible:ring-accent-bright focus-visible:ring-offset-4 focus-visible:ring-offset-paper dark:focus-visible:ring-offset-ink"
            role="region"
            aria-roledescription="carousel"
            aria-label={label}
            tabIndex={0}
            onKeyDown={onKeyDown}
        >
            {/* tabIndex -1: some browsers make a scrolling list a tab stop of its own. */}
            <div
                ref={trackRef}
                tabIndex={-1}
                onScroll={onScroll}
                className="relative flex snap-x snap-mandatory overflow-x-auto overflow-y-hidden outline-none [scrollbar-width:none]"
            >
                {items.map((item, i) => (
                    <div
                        key={i}
                        role="group"
                        aria-roledescription="slide"
                        aria-label={`${i + 1} of ${count}`}
                        inert={i !== active}
                        className="w-full shrink-0 snap-center snap-always px-1 py-3"
                    >
                        {(i === 0 || isClient) && renderItem(item)}
                    </div>
                ))}
            </div>
            <p className="sr-only" aria-live="polite" aria-atomic="true">
                {announcement}
            </p>

            <div className="mt-4 flex items-center justify-between gap-3">
                <button type="button" onClick={() => go(-1)} aria-label="Previous slide" className={navButton}>
                    <Arrow path="M4 6h2v12H4zm10.293-.707L7.586 12l6.707 6.707 1.414-1.414L11.414 13H20v-2h-8.586l4.293-4.293z" />
                </button>
                <div className="flex items-center gap-1.5" aria-hidden="true">
                    {items.map((_, i) => (
                        <span
                            key={i}
                            className={`h-1.5 rounded-full transition-all duration-500 ${
                                i === active ? 'w-6 bg-signal' : 'w-1.5 bg-dark/20 dark:bg-white/25'
                            }`}
                        />
                    ))}
                </div>
                <button type="button" onClick={() => go(1)} aria-label="Next slide" className={navButton}>
                    <Arrow path="M18 6h2v12h-2zM4 13h8.586l-4.293 4.293 1.414 1.414L16.414 12 9.707 5.293 8.293 6.707 12.586 11H4z" />
                </button>
            </div>
            <p className="sr-only">Use the left and right arrow keys to change slides.</p>
        </div>
    );
}

export default SlideShow;
