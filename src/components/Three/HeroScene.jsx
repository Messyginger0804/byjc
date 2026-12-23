'use client';

import { useEffect, useRef } from 'react';
import { startOrb } from './orb';

/**
 * Lazy-loaded WebGL scene. Mount only after HeroCanvas has decided 3D is allowed.
 * Props: profile (from getQualityProfile), onReady (the scene has been drawn), onFail (no WebGL, or it was lost).
 */
export default function HeroScene({ profile, onReady, onFail }) {
  const container = useRef(null);
  useEffect(() => startOrb(container.current, profile, { onReady, onFail }), [profile, onReady, onFail]);
  return <div ref={container} className="absolute inset-0" />;
}
