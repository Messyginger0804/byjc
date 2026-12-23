'use client';

import { useEffect } from 'react';
import { startMotion } from './features';

/**
 * Mounted once in the root layout. Starts the observer behind `Reveal` and `Stagger` and the other small scripts
 * in features.js.
 *
 * @param {{ children: React.ReactNode }} props
 */
export default function MotionProvider({ children }) {
  useEffect(() => startMotion(), []);
  return children;
}
