'use client';

import { useEffect, useRef } from 'react';

const MAX_TILT = 8;

/**
 * External-link tile with a premium hover: eased 3D tilt toward a fine pointer, cursor spotlight + glare,
 * animated gradient border and a lifted logo. The visual states are CSS (.brand-tile in globals.css) gated to
 * fine pointer / no reduced motion; JS only sets the tilt and the --mx/--my vars. The DOM is identical
 * on server, client, touch and keyboard, so hydration never remounts children.
 *
 * @param {object} props
 * @param {string} props.href
 * @param {string} [props.className]
 * @param {React.ReactNode} props.children
 */
export default function BrandTile({ href, className = '', children }) {
  const ref = useRef(null);
  const canTilt = useRef(false);

  useEffect(() => {
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => {
      canTilt.current = fine.matches && !reduce.matches;
    };
    update();
    fine.addEventListener('change', update);
    reduce.addEventListener('change', update);
    return () => {
      fine.removeEventListener('change', update);
      reduce.removeEventListener('change', update);
    };
  }, []);

  const onPointerMove = (e) => {
    if (e.pointerType !== 'mouse') return;
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${e.clientX - r.left}px`);
    el.style.setProperty('--my', `${e.clientY - r.top}px`);
    if (canTilt.current) {
      const tilt = (share) => `${((share * 2 - 1) * MAX_TILT).toFixed(2)}deg`;
      const [x, y] = [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
      el.style.transform = `perspective(800px) rotateX(${tilt(1 - y)}) rotateY(${tilt(x)})`;
    }
  };
  const onPointerLeave = () => {
    ref.current.style.transform = '';
  };

  return (
    <a
      ref={ref}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={`brand-tile ${className}`}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
    >
      <span aria-hidden="true" className="brand-glow" />
      <span aria-hidden="true" className="brand-fx" />
      {children}
      <span aria-hidden="true" className="brand-arrow">↗</span>
    </a>
  );
}
