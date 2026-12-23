'use client';

import { useRef } from 'react';
import usePointerMotionEnabled from './usePointerMotionEnabled';

/**
 * Subtle 3D pointer tilt with a moving glare. Tilt is disabled (same DOM) on touch / reduced motion.
 * Add your own surface classes (e.g. `glass-card`) via className.
 *
 * @param {object} props
 * @param {string} [props.className]
 * @param {number} [props.max=6]  Max tilt in degrees.
 * @param {React.ReactNode} props.children
 */
export default function TiltCard({ className, max = 6, children }) {
  const enabled = usePointerMotionEnabled();
  const glareRef = useRef(null);

  const onMove = (e) => {
    const card = e.currentTarget;
    const r = card.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    const tilt = (share) => `${((share * 2 - 1) * max).toFixed(2)}deg`;
    card.style.transform = `rotateX(${tilt(1 - py)}) rotateY(${tilt(px)})`;
    const glare = glareRef.current.style;
    glare.backgroundImage = `radial-gradient(400px circle at ${px * 100}% ${py * 100}%, rgb(255 255 255 / 0.14), transparent 60%)`;
    glare.opacity = '1';
  };
  const onLeave = (e) => {
    e.currentTarget.style.transform = '';
    glareRef.current.style.opacity = '0';
  };

  // One stable DOM shape: outer keeps the caller's classes (glass-card hover, h-full, ...);
  // the inner element carries the tilt so its inline transform never overrides CSS hover.
  return (
    <div className={className} style={enabled ? { perspective: 900 } : undefined}>
      <div
        className="relative h-full w-full rounded-[inherit]"
        style={enabled ? { transformStyle: 'preserve-3d', transition: 'transform 0.35s cubic-bezier(0.22, 1, 0.36, 1)' } : undefined}
        onPointerMove={enabled ? onMove : undefined}
        onPointerLeave={enabled ? onLeave : undefined}
      >
        {children}
        <span
          ref={glareRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[inherit]"
          style={{ opacity: 0 }}
        />
      </div>
    </div>
  );
}
