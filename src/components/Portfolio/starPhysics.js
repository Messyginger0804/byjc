// Zero gravity for the highlight bubbles, free of the DOM. A bubble is a capsule: a pill of `w` by `h` centred on
// `x`, `y`, inside a box from 0,0 to `bounds.w`,`bounds.h`. Units are CSS pixels and seconds.

export const MAX_SPEED = 900;
const MAX_DT = 0.05; // a long gap (hidden tab) slows the world instead of making it jump
const STEP = 1 / 120; // MAX_SPEED moves 7.5 px in one: less than the radius of any pill, so nothing tunnels
const BOUNCE = 0.86;

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

export function createBody({ x, y, w, h }, random = Math.random) {
  const angle = (random() - 0.5) * 1.2 + (random() < 0.5 ? Math.PI : 0); // mostly sideways: the strip is wide
  const cruise = 16 + random() * 16;
  return {
    x, y, w, h, cruise, vx: Math.cos(angle) * cruise, vy: Math.sin(angle) * cruise,
    phase: random() * 7, t: 0, squash: 0, squashX: true, held: false, hovered: false,
  };
}

/** How deep two bubbles overlap (negative: apart) and the direction from `a` to `b`. */
export function separation(a, b, bounds) {
  const reach = (a.h + b.h) / 2;
  const core = (a.w - a.h) / 2 + (b.w - b.h) / 2;
  const across = b.x - a.x;
  const gap = Math.abs(across) - Math.max(0, core);
  const dy = b.y - a.y;
  // Too tall to pass over each other: they can only part sideways.
  if (bounds && a.h + b.h > bounds.h && gap < reach) {
    return { depth: reach - gap, nx: across < 0 ? -1 : 1, ny: 0 };
  }
  const dx = gap > 0 ? gap * Math.sign(across) : 0;
  const d = Math.hypot(dx, dy);
  if (d < 1e-6) return { depth: reach, nx: 0, ny: dy < 0 ? -1 : 1 };
  return { depth: reach - d, nx: dx / d, ny: dy / d };
}

function wall(body, axis, speed, size, room) {
  if (size >= room) {
    body[axis] = room / 2;
    body[speed] = 0;
    return;
  }
  const min = size / 2;
  const max = room - size / 2;
  if (body[axis] >= min && body[axis] <= max) return;
  const low = body[axis] < min;
  body[axis] = low ? min : max;
  if (body.held || (low ? body[speed] >= 0 : body[speed] <= 0)) return;
  hit(body, Math.abs(body[speed]), axis === 'x');
  body[speed] *= -BOUNCE;
}

function hit(body, speed, sideways) {
  if (speed < 12) return;
  body.squash = Math.max(body.squash, clamp(speed / 320, 0.25, 1));
  body.squashX = sideways;
  body.t = 0;
}

/** Brings every bubble back inside the box. */
export function contain(bodies, bounds) {
  for (const b of bodies) {
    wall(b, 'x', 'vx', b.w, bounds.w);
    wall(b, 'y', 'vy', b.h, bounds.h);
  }
}

function collide(a, b, bounds) {
  const { depth, nx, ny } = separation(a, b, bounds);
  if (depth <= 0) return;
  const ia = a.held ? 0 : 1 / (a.w * a.h);
  const ib = b.held ? 0 : 1 / (b.w * b.h);
  const total = ia + ib;
  if (!total) return;
  a.x -= (nx * depth * ia) / total;
  a.y -= (ny * depth * ia) / total;
  b.x += (nx * depth * ib) / total;
  b.y += (ny * depth * ib) / total;
  const closing = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (closing >= 0) return;
  const impulse = (-(1 + BOUNCE) * closing) / total;
  a.vx -= impulse * ia * nx;
  a.vy -= impulse * ia * ny;
  b.vx += impulse * ib * nx;
  b.vy += impulse * ib * ny;
  const sideways = Math.abs(nx) > Math.abs(ny);
  hit(a, -closing, sideways);
  hit(b, -closing, sideways);
}

/** Lets a flung bubble slow down to its drifting speed, and keeps a drifting one from stopping. */
function drift(b, dt) {
  let speed = Math.hypot(b.vx, b.vy);
  if (speed < 1) {
    b.vx = Math.cos(b.phase);
    b.vy = Math.sin(b.phase);
    speed = 1;
  }
  const goal = b.hovered ? 1 : b.cruise;
  const next = Math.min(MAX_SPEED, goal + (speed - goal) * Math.exp(-(b.hovered ? 7 : 0.9) * dt));
  const turn = Math.sin(b.phase) * 0.25 * dt; // a slow wander
  const cos = (Math.cos(turn) * next) / speed;
  const sin = (Math.sin(turn) * next) / speed;
  const { vx, vy } = b;
  b.vx = vx * cos - vy * sin;
  b.vy = vx * sin + vy * cos;
}

export function step(bodies, bounds, dt) {
  const time = clamp(dt, 0, MAX_DT);
  const count = Math.ceil(time / STEP);
  const h = count ? time / count : 0;
  for (let s = 0; s < count; s += 1) {
    for (const b of bodies) {
      b.phase += h * 0.4;
      b.t += h;
      b.squash *= Math.exp(-7 * h);
      if (b.held) continue;
      drift(b, h);
      b.x += b.vx * h;
      b.y += b.vy * h;
    }
    for (let pass = 0; pass < 2; pass += 1) {
      for (let i = 0; i < bodies.length; i += 1) {
        for (let j = i + 1; j < bodies.length; j += 1) collide(bodies[i], bodies[j], bounds);
      }
      contain(bodies, bounds);
    }
  }
}

/** A near pointer nudges a bubble away; one under the pointer slows down so that it can be caught. */
export function repel(bodies, pointer, dt) {
  for (const b of bodies) {
    const core = Math.max(0, (b.w - b.h) / 2);
    const dx = b.x - clamp(pointer?.x ?? 0, b.x - core, b.x + core);
    const dy = b.y - (pointer?.y ?? 0);
    const d = Math.hypot(dx, dy);
    const gap = d - b.h / 2;
    b.hovered = Boolean(pointer) && gap <= 10;
    if (!pointer || b.held || b.hovered || gap > 80) continue;
    const push = (260 * (1 - gap / 80) * Math.min(dt, MAX_DT)) / d;
    b.vx += dx * push;
    b.vy += dy * push;
  }
}

export function kick(bodies, random = Math.random) {
  for (const b of bodies) {
    const angle = random() * Math.PI * 2;
    const speed = 240 + random() * 220;
    b.vx = Math.cos(angle) * speed;
    b.vy = Math.sin(angle) * speed;
  }
}

/** A free place for a `w` by `h` bubble, `near` if that is free, or null. */
export function findSpot(bodies, bounds, w, h, random = Math.random, near = null) {
  const axis = (size, room, at) => (size >= room ? room / 2 : clamp(at, size / 2, room - size / 2));
  for (let i = near ? -1 : 0; i < 60; i += 1) {
    const spot = {
      x: axis(w, bounds.w, i < 0 ? near.x : random() * bounds.w),
      y: axis(h, bounds.h, i < 0 ? near.y : random() * bounds.h),
    };
    if (bodies.every((other) => separation(other, { ...spot, w, h }, bounds).depth < -4)) return spot;
  }
  return null;
}

/** How many bubbles float at once in a strip of this width. */
export const capacity = (width) => 3 + [560, 900, 1150, 1450].filter((min) => width >= min).length;
