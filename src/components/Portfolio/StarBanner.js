'use client';

import React, { useEffect, useRef, useState } from 'react';

const CONTROL = 'inline-flex h-8 items-center justify-center gap-1.5 rounded-full glass px-2.5 font-mono-jb text-[0.65rem] font-medium uppercase tracking-[0.14em] text-dark dark:text-white sm:px-3.5 disabled:opacity-40';

/**
 * The highlights as bubbles in zero gravity over a starfield (.star-* in globals.css). The server renders a static row of pills; starStrip.js, loaded when the browser is idle, sets them
 * floating. With reduced motion it is never loaded and the list wraps.
 */
export default function StarBanner({ insights }) {
    const root = useRef(null);
    const strip = useRef(null);
    const [start, setStart] = useState(null);
    const [motion, setMotion] = useState(false);
    const [paused, setPaused] = useState(false);
    const live = Boolean(start) && motion;
    const any = Boolean(insights?.length);

    useEffect(() => {
        const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)');
        if (!any || !reduced) return undefined;
        const follow = () => setMotion(!reduced.matches);
        follow();
        reduced.addEventListener('change', follow);
        return () => reduced.removeEventListener('change', follow);
    }, [any]);

    useEffect(() => {
        if (!motion || start) return undefined;
        let cancelled = false;
        const load = () => import('./starStrip').then(
            (module) => { if (!cancelled) setStart(() => module.startStarStrip); },
            () => {}, // the static row stays
        );
        const idle = window.requestIdleCallback;
        const id = idle ? idle(load, { timeout: 2000 }) : window.setTimeout(load, 200);
        return () => {
            cancelled = true;
            if (idle) window.cancelIdleCallback(id);
            else window.clearTimeout(id);
        };
    }, [motion, start]);

    // After the controls are shown: the bubbles keep clear of their width.
    useEffect(() => {
        if (!live) return undefined;
        const running = start(root.current);
        strip.current = running;
        return () => {
            strip.current = null;
            running.destroy();
        };
    }, [live, start]);

    useEffect(() => { strip.current?.setPaused(paused); }, [paused, live]);

    if (!any) return null;

    return (
        <div ref={root} role="region" aria-label="Highlights" className="star-strip">
            <canvas aria-hidden="true" />
            <ul className="star-facts">
                {insights.map((text) => <li key={text}>{text}</li>)}
            </ul>
            <div data-controls hidden={!live} className="absolute right-2 top-1/2 z-10 flex -translate-y-1/2 flex-col gap-1.5 sm:right-4">
                <button type="button" aria-pressed={paused} onClick={() => setPaused(!paused)} className={CONTROL}>
                    <svg aria-hidden="true" viewBox="0 0 16 16" className="h-3.5 w-3.5 fill-current">
                        <path d={paused ? 'M4 2.5v11l9-5.5z' : 'M3.5 2h3v12h-3zM9.5 2h3v12h-3z'} />
                    </svg>
                    <span className="sr-only sm:not-sr-only">Pause highlights</span>
                </button>
                <button type="button" disabled={paused} onClick={() => strip.current?.shake()} className={CONTROL}>
                    <svg aria-hidden="true" viewBox="0 0 16 16" className="h-3.5 w-3.5 fill-current">
                        <path d="M8 0l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" />
                    </svg>
                    <span className="sr-only sm:not-sr-only">Shake</span>
                </button>
            </div>
        </div>
    );
}
