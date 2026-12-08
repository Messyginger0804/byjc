'use client';

import Link from 'next/link';

// Root error boundary. Next passes `retry` (re-fetch and re-render the segment); the error itself is never
// shown to visitors: server messages are masked in production and a database error can name internals.
export default function RootError({ retry }) {
    return (
        <div className="container-page min-h-[60vh] flex items-center justify-center py-16">
            <div className="glass-card max-w-lg w-full p-8 md:p-12 text-center hover:!translate-y-0" role="alert">
                <p className="eyebrow text-gradient mb-4">Error / Signal lost</p>
                <h2 className="display-md font-display mb-4">Something went wrong!</h2>
                <p className="text-muted mb-8">
                    This page failed to load. Try again in a moment.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-4">
                    <button
                        type="button"
                        onClick={() => retry()}
                        className="rounded-full bg-signal-cta px-7 py-3 font-semibold text-white shadow-glow transition-transform hover:scale-[1.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:focus-visible:ring-accent-bright focus-visible:ring-offset-2"
                    >
                        Try again
                    </button>
                    <Link href="/" className="font-semibold underline underline-offset-4">
                        Go back home
                    </Link>
                </div>
            </div>
        </div>
    );
}
