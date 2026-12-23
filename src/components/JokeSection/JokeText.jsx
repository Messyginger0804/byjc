'use client';

import styles from './joke.module.css';

export default function JokeText({ currentJoke, setupText, showPunchline, punchlineText }) {
  if (!currentJoke) {
    return <p className="text-xl italic text-muted">No jokes found. Our joke teller is currently on a break! 😴</p>;
  }

  return (
    <>
      <p aria-hidden="true" className="font-display text-2xl font-semibold leading-tight tracking-tight text-balance md:text-4xl">
        {setupText}
      </p>

      {showPunchline && (
        <div className={`space-y-6 ${styles.punchline}`} style={{ perspective: 800 }}>
          <div className="mx-auto h-px w-24 bg-signal opacity-60" />
          <p aria-hidden="true" className="font-display text-xl font-medium italic leading-relaxed tracking-tight text-accent dark:text-amber md:text-3xl">
            {punchlineText}
          </p>
        </div>
      )}
    </>
  );
}
