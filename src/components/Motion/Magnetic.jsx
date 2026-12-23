'use client';

import { useRef } from 'react';
import usePointerMotionEnabled from './usePointerMotionEnabled';

/**
 * Magnetic hover: wrapped content is pulled toward the pointer. No-op on coarse pointers and
 * with reduced motion. Renders an inline-block wrapper so it does not affect layout size.
 *
 * @param {object} props
 * @param {number} [props.strength=0.3]  Fraction of the pointer offset to follow.
 * @param {string} [props.className]
 * @param {React.ReactNode} props.children
 */
export default function Magnetic({ strength = 0.3, className, children }) {
  const ref = useRef(null);
  const enabled = usePointerMotionEnabled();

  const onMove = (e) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - (r.left + r.width / 2)) * strength;
    const y = (e.clientY - (r.top + r.height / 2)) * strength;
    el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  };
  const onLeave = () => {
    ref.current.style.transform = '';
  };

  return (
    <div
      ref={ref}
      className={`inline-block ${className || ''}`}
      style={enabled ? { transition: 'transform 0.25s cubic-bezier(0.22, 1, 0.36, 1)' } : undefined}
      onPointerMove={enabled ? onMove : undefined}
      onPointerLeave={enabled ? onLeave : undefined}
    >
      {children}
    </div>
  );
}
