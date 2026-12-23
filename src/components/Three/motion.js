// What the orb does over time, free of WebGL and the DOM.
import { clamp, damp, perspective, smoothstep, transform } from './math';

const FOV = (40 * Math.PI) / 180;
const CAMERA_Z = 5.2;
const VIEW_HEIGHT = 2 * Math.tan(FOV / 2) * CAMERA_Z; // world units visible at the orb's depth
const MAX_STEP = 0.05; // seconds; a long gap slows the animation instead of making it jump

/** `theme` is 1 for dark and 0 for light. The scene starts dark and blends to the page's theme. */
export const createMotion = () => ({ t: 0, px: 0, py: 0, spin: 0, theme: 1 });

/** Advance by `seconds`. `inputs`: pointer `x`, `y` in -1..1 (y up), `has` a pointer yet, `dark` theme. */
export function advance(motion, inputs, seconds) {
  const dt = clamp(seconds, 0, MAX_STEP);
  const t = motion.t + dt;
  // Drift gently while there is no pointer (touch devices).
  const tx = inputs.has ? inputs.x : Math.sin(t * 0.27) * 0.45;
  const ty = inputs.has ? inputs.y : Math.cos(t * 0.21) * 0.3;
  motion.t = t;
  motion.px = damp(motion.px, tx, 3, dt);
  motion.py = damp(motion.py, ty, 3, dt);
  motion.theme = damp(motion.theme, inputs.dark ? 1 : 0, 2.5, dt);
  motion.spin += dt * 0.12;
}

export const projection = (aspect) => perspective(FOV, aspect, 0.1, 30);

/**
 * Placement of the three parts for one frame.
 * `offset`: horizontal shift of the orb as a fraction of the canvas width. `scroll`: page scroll in viewport heights.
 */
export function place(motion, { aspect, offset, scroll }) {
  const { px, py, spin } = motion;
  const width = VIEW_HEIGHT * aspect;
  const sc = clamp(scroll / 0.9, 0, 1);
  const k = Math.min(1, (width * (1 - 2 * offset)) / 3.4, VIEW_HEIGHT / 3.4) * (1 - 0.2 * sc);
  const x = width * offset;
  const y = sc * 0.5;
  return {
    opacity: 1 - smoothstep(sc, 0.15, 1), // fade out as the hero leaves the viewport
    glow: transform([x, y, -CAMERA_Z - 1.4 * k], k, [0, 0, 0]),
    orb: transform([x, y, -CAMERA_Z], k, [0.15 - py * 0.25, spin + px * 0.35, 0]),
    halo: transform([x - k * px * 0.25, y - k * py * 0.15, -CAMERA_Z], k, [1.05, spin * 0.4, -0.35]),
  };
}
