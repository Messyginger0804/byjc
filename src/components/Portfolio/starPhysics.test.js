import { describe, expect, it } from 'vitest';
import { MAX_SPEED, capacity, contain, createBody, findSpot, kick, repel, separation, step } from './starPhysics';

/** A repeatable stand-in for Math.random. */
const random = (seed = 7) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const inside = (b, bounds) => b.x - b.w / 2 >= -0.01 && b.x + b.w / 2 <= bounds.w + 0.01
  && b.y - b.h / 2 >= -0.01 && b.y + b.h / 2 <= bounds.h + 0.01;

function crowd(bounds, sizes, rng) {
  const bodies = [];
  for (const [w, h] of sizes) {
    const spot = findSpot(bodies, bounds, w, h, rng);
    expect(spot).not.toBeNull();
    bodies.push(createBody({ ...spot, w, h }, rng));
  }
  return bodies;
}

describe('starPhysics', () => {
  it.each([
    ['a desktop strip', { w: 1200, h: 100 }, [[240, 30], [180, 30], [300, 30], [200, 30], [150, 30], [220, 30]]],
    ['a phone strip with two-line pills', { w: 330, h: 88 }, [[170, 40], [110, 28], [130, 28]]],
  ])('keeps bubbles in bounds and apart over ten minutes: %s', (_, bounds, sizes) => {
    const rng = random();
    const bodies = crowd(bounds, sizes, rng);
    let worst = 0;
    let travelled = 0;
    for (let frame = 0; frame < 36000; frame += 1) {
      if (frame % 900 === 0) kick(bodies, rng);
      const { x } = bodies[0];
      step(bodies, bounds, 1 / 60);
      travelled += Math.abs(bodies[0].x - x);
      for (const [i, a] of bodies.entries()) {
        if (!inside(a, bounds)) throw new Error(`out of bounds at frame ${frame}`);
        for (const b of bodies.slice(i + 1)) worst = Math.max(worst, separation(a, b).depth);
      }
    }
    expect(worst).toBeLessThan(12);
    expect(travelled).toBeGreaterThan(1000);
  });

  it('separates two colliding bubbles and sends them apart', () => {
    const bounds = { w: 800, h: 100 };
    const a = createBody({ x: 300, y: 50, w: 160, h: 30 }, random());
    const b = createBody({ x: 450, y: 52, w: 160, h: 30 }, random(3));
    Object.assign(a, { vx: 100, vy: 0 });
    Object.assign(b, { vx: -100, vy: 0 });
    expect(separation(a, b).depth).toBeGreaterThan(0);
    for (let i = 0; i < 30; i += 1) step([a, b], bounds, 1 / 60);
    expect(separation(a, b).depth).toBeLessThanOrEqual(0.5);
    expect(a.vx).toBeLessThan(0);
    expect(b.vx).toBeGreaterThan(0);
  });

  it('does not launch or tunnel anything after a long gap', () => {
    const bounds = { w: 800, h: 100 };
    const a = createBody({ x: 300, y: 50, w: 100, h: 30 }, random());
    const b = createBody({ x: 420, y: 50, w: 100, h: 30 }, random(3));
    Object.assign(a, { vx: MAX_SPEED, vy: 0 });
    Object.assign(b, { vx: 0, vy: 0 });
    step([a, b], bounds, 600);
    expect(a.x).toBeLessThan(b.x);
    expect(a.x - 300).toBeLessThanOrEqual(MAX_SPEED * 0.05);
    expect(inside(a, bounds) && inside(b, bounds)).toBe(true);
    expect(Math.hypot(b.vx, b.vy)).toBeLessThanOrEqual(MAX_SPEED * 2);
  });

  it('centres a bubble that is wider than the strip', () => {
    const bounds = { w: 120, h: 20 };
    const body = createBody({ x: 0, y: 90, w: 200, h: 30 }, random());
    contain([body], bounds);
    step([body], bounds, 0.05);
    expect([body.x, body.y]).toEqual([60, 10]);
    expect(findSpot([], bounds, 200, 30, random())).toEqual({ x: 60, y: 10 });
  });

  it('finds no spot in a full strip', () => {
    const full = createBody({ x: 100, y: 20, w: 200, h: 40 }, random());
    expect(findSpot([full], { w: 200, h: 40 }, 100, 30, random())).toBeNull();
  });

  it('holds a hovered bubble still, pushes a near one away and never moves a held one', () => {
    const make = () => Object.assign(createBody({ x: 200, y: 50, w: 100, h: 30 }, random()), { vx: 30, vy: 0 });
    const near = make();
    repel([near], { x: 280, y: 50 }, 0.05);
    expect(near.vx).toBeLessThan(30);
    const under = make();
    repel([under], { x: 200, y: 50 }, 0.05);
    expect(under.hovered).toBe(true);
    step([under], { w: 800, h: 100 }, 0.05);
    expect(Math.abs(under.vx)).toBeLessThan(30);
    const held = Object.assign(make(), { held: true });
    step([held], { w: 800, h: 100 }, 0.05);
    repel([held], { x: 280, y: 50 }, 0.05);
    expect([held.x, held.vx]).toEqual([200, 30]);
  });

  it('shows three bubbles on a phone and five to seven on a wide screen', () => {
    expect(capacity(330)).toBe(3);
    expect(capacity(1000)).toBe(5);
    expect(capacity(1230)).toBe(6);
    expect(capacity(1900)).toBe(7);
  });
});
