// The running star strip: turns the static list of StarBanner into floating bubbles over a starfield.
// Its own chunk, loaded when the browser is idle. The facts stay where React put them; only their styles change.
import { MAX_SPEED, capacity, contain, createBody, findSpot, kick, repel, step } from './starPhysics';
import { createField } from './starField';

const PAD = 5; // room around the bubbles for their glow
const SWAP = 3.5; // seconds between two facts taking turns
const LEAVE = 0.35;
const PATIENCE = 4; // turns a wide fact lets others go first, before room is made for it

export function startStarStrip(root, { paused = false } = {}) {
  const items = [...root.querySelectorAll('li')];
  const canvas = root.querySelector('canvas');
  const controls = root.querySelector('[data-controls]');
  const field = createField(canvas);
  const html = document.documentElement;
  const size = { x: 0, w: 0, h: 0 };
  const bounds = { w: 0, h: 0 };
  let dark = html.classList.contains('dark');
  let visible = true;
  let frame = 0;
  let last = null;
  let active = []; // bubbles in the world
  let leaving = [];
  const queue = items.map((_, i) => i); // facts waiting their turn
  let swapIn = SWAP;
  let spawnIn = 0;
  let spawnAt = null;
  let passed = 0; // turns the next fact in line has missed for lack of room
  let pointer = null;
  let drag = null;
  let lean = 0;

  // Where the static pills are now: the first bubbles start there, as if gravity had just been switched off.
  const startAt = items.map((el) => ({ x: el.offsetLeft + el.offsetWidth / 2, y: el.offsetTop + el.offsetHeight / 2 }));
  root.setAttribute('data-live', '');

  function write(b, opacity, scale) {
    const wobble = b.squash * Math.cos(b.t * 26) * 0.16;
    const sx = scale * (1 + (b.squashX ? -wobble : wobble * 0.7));
    const sy = scale * (1 + (b.squashX ? wobble * 0.7 : -wobble));
    const tilt = Math.max(-3.5, Math.min(3.5, b.vx * 0.018));
    b.el.style.transform = `translate3d(${(b.x - b.w / 2 + PAD).toFixed(2)}px, ${(b.y - b.h / 2 + PAD).toFixed(2)}px, 0) rotate(${tilt.toFixed(2)}deg) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
    b.el.style.opacity = opacity.toFixed(2);
  }

  function render() {
    field.draw(dark, lean);
    for (const b of active) {
      // Springs in: overshoots once and settles. A bubble that was already on screen does not.
      const spring = b.age === null || b.age > 1 ? 1 : 1 - Math.exp(-7 * b.age) * Math.cos(13 * b.age);
      write(b, b.age === null ? 1 : Math.min(1, b.age * 8), spring * (b.held ? 1.08 : b.hovered ? 1.05 : 1));
    }
    for (const b of leaving) write(b, b.gone / LEAVE, 0.8 + (0.2 * b.gone) / LEAVE);
    root.toggleAttribute('data-warp', field.warping);
  }

  function add(index, spot, age = 0) {
    const el = items[index];
    const b = createBody({ ...spot, w: el.offsetWidth, h: el.offsetHeight });
    Object.assign(b, { el, index, age, born: performance.now() });
    el.setAttribute('data-on', '');
    el.style.pointerEvents = 'auto';
    active.push(b);
  }

  function remove(b, fade) {
    active = active.filter((other) => other !== b);
    queue.push(b.index);
    b.el.removeAttribute('data-on');
    b.el.style.pointerEvents = '';
    b.gone = fade;
    if (fade) leaving.push(b);
    else b.el.style.opacity = '';
  }

  /** Brings in the next waiting fact. A narrower one may go first while the next has no room. */
  function spawn() {
    if (active.length >= capacity(bounds.w)) return false;
    const ready = queue.filter((i) => !leaving.some((b) => b.index === i));
    for (const index of passed < PATIENCE ? ready : ready.slice(0, 1)) {
      const el = items[index];
      const spot = findSpot(active, bounds, el.offsetWidth, el.offsetHeight, Math.random, spawnAt);
      if (!spot) continue;
      passed = index === ready[0] ? 0 : passed + 1;
      queue.splice(queue.indexOf(index), 1);
      add(index, spot);
      spawnAt = null;
      return true;
    }
    passed += 1;
    return false;
  }

  function advance(dt) {
    for (const b of active) if (b.age !== null) b.age += dt;
    for (const b of leaving) b.gone -= dt;
    for (const b of leaving.filter((other) => other.gone <= 0)) b.el.style.opacity = '';
    leaving = leaving.filter((b) => b.gone > 0);
    swapIn -= dt;
    spawnIn -= dt;
    if (swapIn <= 0 && queue.length) {
      const oldest = active.filter((b) => !b.held && !b.hovered).sort((a, b) => a.born - b.born)[0];
      if (oldest) {
        remove(oldest, LEAVE);
        spawnIn = LEAVE;
      }
      swapIn = passed < PATIENCE ? SWAP : 1;
    }
    if (spawnIn <= 0) {
      spawn();
      spawnIn = 0.25;
    }
    repel(active, drag ? null : pointer, dt);
    step(active, bounds, dt);
    lean += ((pointer ? pointer.x / (size.w || 1) - 0.5 : 0) - lean) * Math.min(1, dt * 3);
    field.advance(dt);
  }

  function tick(now) {
    const dt = last === null ? 0 : Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    advance(dt);
    render();
    frame = requestAnimationFrame(tick);
  }

  /** Runs the frame loop only while someone can see it move. */
  function sync() {
    const run = !paused && visible && !document.hidden;
    if (run && !frame) {
      last = null;
      frame = requestAnimationFrame(tick);
    } else if (!run && frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  }

  function measure() {
    size.w = root.clientWidth;
    size.h = root.clientHeight;
    bounds.w = Math.max(0, size.w - controls.offsetWidth - PAD * 2 - 16);
    bounds.h = Math.max(0, size.h - PAD * 2);
    field.resize(size.w, size.h, Math.min(window.devicePixelRatio || 1, 2));
    for (const b of [...active, ...leaving]) {
      b.w = b.el.offsetWidth;
      b.h = b.el.offsetHeight;
    }
    while (active.length > capacity(bounds.w)) remove(active.at(-1), 0);
    contain(active, bounds);
    render();
  }

  const local = (e) => {
    const box = root.getBoundingClientRect();
    return { x: e.clientX - box.left - PAD, y: e.clientY - box.top - PAD };
  };

  function down(e) {
    const el = e.target.closest?.('li');
    const b = el && active.find((other) => other.el === el);
    if (!b || paused || drag || e.button > 0) return;
    const p = local(e);
    drag = { b, id: e.pointerId, dx: p.x - b.x, dy: p.y - b.y, from: p, moved: 0, trail: [{ ...p, t: e.timeStamp }] };
    b.held = true;
    el.setPointerCapture?.(e.pointerId);
    if (e.pointerType === 'mouse') e.preventDefault(); // no text selection while dragging
  }

  function move(e) {
    const p = local(e);
    pointer = e.pointerType === 'mouse' ? p : null;
    if (!drag || e.pointerId !== drag.id) return;
    drag.moved = Math.max(drag.moved, Math.hypot(p.x - drag.from.x, p.y - drag.from.y));
    drag.trail = [...drag.trail.filter((point) => e.timeStamp - point.t < 100), { ...p, t: e.timeStamp }];
    if (drag.moved > 8) {
      drag.b.x = p.x - drag.dx;
      drag.b.y = p.y - drag.dy;
      contain([drag.b], bounds);
    }
  }

  function pop(b) {
    field.burst(b.x + PAD, b.y + PAD);
    if (/Star Trek/i.test(b.el.textContent)) field.startWarp();
    spawnAt = { x: b.x, y: b.y };
    remove(b, 0);
    spawnIn = 0.2;
  }

  function release(e, cancelled) {
    if (!drag || e.pointerId !== drag.id) return;
    const { b, moved, trail } = drag;
    drag = null;
    b.held = false;
    if (cancelled || !active.includes(b)) return;
    if (moved <= 8) {
      pop(b);
      render();
      return;
    }
    const end = { ...local(e), t: e.timeStamp };
    const start = trail.find((point) => end.t - point.t < 100) ?? trail.at(-1);
    const seconds = Math.max(0.016, (end.t - start.t) / 1000);
    b.vx = (end.x - start.x) / seconds;
    b.vy = (end.y - start.y) / seconds;
    const speed = Math.hypot(b.vx, b.vy);
    if (speed > MAX_SPEED) {
      b.vx *= MAX_SPEED / speed;
      b.vy *= MAX_SPEED / speed;
    }
  }

  const listeners = {
    pointerdown: down,
    pointermove: move,
    pointerup: (e) => release(e, false),
    pointercancel: (e) => release(e, true),
    pointerleave: () => { pointer = null; },
  };
  Object.entries(listeners).forEach(([type, fn]) => root.addEventListener(type, fn));
  document.addEventListener('visibilitychange', sync);

  const theme = new MutationObserver(() => {
    dark = html.classList.contains('dark');
    render();
  });
  theme.observe(html, { attributes: true, attributeFilter: ['class'] });

  const seen = window.IntersectionObserver && new IntersectionObserver((entries) => {
    visible = entries.at(-1).isIntersecting;
    sync();
  });
  seen?.observe(root);

  const sized = window.ResizeObserver && new ResizeObserver(measure);
  sized?.observe(root);
  document.fonts?.addEventListener('loadingdone', measure);

  measure();
  // The pills that were already on screen stay where they are; the others come in one after another.
  for (let i = 0; i < items.length && active.length < capacity(bounds.w); i += 1) {
    const { x, y } = startAt[i];
    const w = items[i].offsetWidth;
    const h = items[i].offsetHeight;
    const spot = findSpot(active, bounds, w, h, Math.random, { x: x - PAD, y: y - PAD });
    if (!spot || Math.abs(spot.x - (x - PAD)) > w / 2) break;
    add(queue.splice(queue.indexOf(i), 1)[0], spot, null);
  }
  render();
  sync();

  return {
    setPaused(value) {
      paused = value;
      if (drag) {
        drag.b.held = false;
        drag = null;
      }
      sync();
    },
    shake() {
      kick(active);
    },
    destroy() {
      cancelAnimationFrame(frame);
      frame = 0;
      theme.disconnect();
      seen?.disconnect();
      sized?.disconnect();
      document.fonts?.removeEventListener('loadingdone', measure);
      document.removeEventListener('visibilitychange', sync);
      Object.entries(listeners).forEach(([type, fn]) => root.removeEventListener(type, fn));
      root.removeAttribute('data-live');
      root.removeAttribute('data-warp');
      for (const el of items) {
        el.removeAttribute('data-on');
        el.removeAttribute('style');
      }
      field.resize(0, 0, 1);
    },
  };
}
