import { describe, expect, it } from 'vitest';
import { advance, createMotion, place } from './motion';

const inputs = (extra) => ({ x: 0, y: 0, has: false, dark: true, ...extra });
const run = (seconds, step, extra) => {
  const motion = createMotion();
  for (let i = 0; i < Math.round(seconds / step); i++) advance(motion, inputs(extra), step);
  return motion;
};

describe('advance', () => {
  it('looks the same at 30 as at 60 frames a second', () => {
    const fast = run(4, 1 / 60);
    const slow = run(4, 1 / 30);
    expect(slow.t).toBeCloseTo(fast.t, 9);
    expect(slow.spin).toBeCloseTo(fast.spin, 9);
    expect(slow.px).toBeCloseTo(fast.px, 2);
    expect(slow.py).toBeCloseTo(fast.py, 2);
  });

  it('slows down instead of jumping after a long gap, and never runs backwards', () => {
    const motion = createMotion();
    advance(motion, inputs(), 10);
    expect(motion.t).toBe(0.05);
    advance(motion, inputs(), -1);
    expect(motion.t).toBe(0.05);
  });

  it('eases towards the pointer once there is one', () => {
    const motion = run(4, 1 / 60, { has: true, x: 0.8, y: -0.5 });
    expect(motion.px).toBeCloseTo(0.8, 3);
    expect(motion.py).toBeCloseTo(-0.5, 3);
  });

  it('blends to the light theme and stays dark in the dark one', () => {
    expect(run(1.6, 0.016, { dark: false }).theme).toBeCloseTo(0.018315638888734127, 9);
    expect(run(1.6, 0.016).theme).toBe(1);
  });
});

describe('place', () => {
  const view = { aspect: 1.2, offset: 0, scroll: 0 };

  it('shifts the orb by a fraction of the visible width and shrinks it to fit', () => {
    const centred = place(createMotion(), view).orb;
    const shifted = place(createMotion(), { ...view, offset: 0.2 }).orb;
    expect(centred[12]).toBe(0);
    const width = 2 * Math.tan(Math.PI / 9) * 5.2 * 1.2;
    expect(shifted[12]).toBeCloseTo(width * 0.2, 12);
    expect(centred[0]).toBeCloseTo(1, 12);
    expect(shifted[0]).toBeCloseTo((width * 0.6) / 3.4, 12);
  });

  it('fades out, rises and shrinks while the page scrolls', () => {
    expect(place(createMotion(), view).opacity).toBe(1);
    const half = place(createMotion(), { ...view, scroll: 0.45 });
    expect(half.opacity).toBeGreaterThan(0);
    expect(half.opacity).toBeLessThan(1);
    const gone = place(createMotion(), { ...view, scroll: 0.9 });
    expect(gone.opacity).toBe(0);
    expect(gone.orb[13]).toBe(0.5);
    expect(gone.orb[0]).toBeCloseTo(0.8, 12);
  });
});
