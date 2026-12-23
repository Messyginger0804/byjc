'use client';

import { useEffect } from 'react';

// Module-level flag: false for the very first load (SSR + hydration => no animation, so the
// LCP element is never gated behind JS), true for every later client-side navigation.
let hasNavigated = false;

export default function Template({ children }) {
  useEffect(() => {
    hasNavigated = true;
  }, []);

  return <div className={hasNavigated ? 'page-enter' : undefined}>{children}</div>;
}
