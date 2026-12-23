// Runs the orb in a container element: canvas, inputs, frame loop, pausing and failure.
import { clamp } from './math';
import { advance, createMotion, place } from './motion';
import { createRenderer } from './renderer';

const IDLE_AFTER_MS = 2000;
const IDLE_FRAME_MS = 1000 / 30;

/**
 * `onReady` fires once, with the second frame; `onFail` at most once, when WebGL is missing, a shader does not
 * build or the context is lost. Returns a function that stops everything and releases the context.
 */
export function startOrb(container, profile, { onReady, onFail }) {
  // A canvas keeps its context for life, and stop() gives the context up, so every start needs a new one.
  const canvas = document.createElement('canvas');
  canvas.className = 'block h-full w-full';
  container.append(canvas);

  const motion = createMotion();
  const inputs = { x: 0, y: 0, has: false, dark: true };
  const box = { width: 0, height: 0, offset: 0, stale: true };
  const listeners = new AbortController();
  const root = document.documentElement;
  let gl = null;
  let renderer = null;
  let stopped = false;
  let onscreen = true;
  let frames = 0;
  let dpr = 0;
  let raf = 0;
  let timer = 0;
  let last = 0; // time of the previous frame
  let due = 0; // when the next frame may be drawn while idle
  let activeAt = 0; // last pointer, scroll, theme or size change

  const isIdle = (now) => now - activeAt >= IDLE_AFTER_MS;

  function pause() {
    cancelAnimationFrame(raf);
    clearTimeout(timer);
    raf = 0;
    timer = 0;
  }

  function schedule() {
    if (stopped || raf || timer || !onscreen || document.hidden) return;
    const now = performance.now();
    // While idle, sleep through the display frames in between: an empty animation frame still costs main-thread time.
    const wait = isIdle(now) ? due - now - 8 : 0;
    if (wait > 1) {
      timer = setTimeout(() => {
        timer = 0;
        raf = requestAnimationFrame(tick);
      }, wait);
    } else {
      raf = requestAnimationFrame(tick);
    }
  }

  function wake() {
    activeAt = performance.now();
    if (timer) pause();
    schedule();
  }

  function stop() {
    if (stopped) return;
    stopped = true;
    pause();
    listeners.abort();
    themeObserver.disconnect();
    resizeObserver.disconnect();
    visibility.disconnect();
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    canvas.remove();
  }

  function fail() {
    if (stopped) return;
    stop();
    onFail();
  }

  function draw(now) {
    const ratio = clamp(window.devicePixelRatio, ...profile.dpr);
    if (box.stale || ratio !== dpr) {
      box.stale = false;
      dpr = ratio;
      renderer.resize(box.width, box.height, dpr);
    }
    advance(motion, inputs, (now - last) / 1000);
    renderer.draw(motion, place(motion, {
      aspect: box.width / box.height,
      offset: box.offset,
      scroll: window.scrollY / window.innerHeight,
    }));
    frames += 1;
    if (frames === 2) onReady();
  }

  function tick() {
    raf = 0;
    const now = performance.now();
    const idle = isIdle(now);
    if (idle && now < due - 1) {
      schedule();
      return;
    }
    if (!box.width || !box.height) return; // the resize observer wakes the loop
    try {
      if (renderer.prepare()) draw(now);
    } catch {
      fail();
      return;
    }
    // Keep an average of 30 a second on any display rate, without catching up after a gap.
    due = idle && now < due + IDLE_FRAME_MS ? due + IDLE_FRAME_MS : now + IDLE_FRAME_MS;
    last = now;
    schedule();
  }

  /** Paused time does not count. */
  function resume() {
    pause();
    last = performance.now();
    wake();
  }

  function measure() {
    const { width, height } = container.getBoundingClientRect();
    if (width === box.width && height === box.height) return;
    // The same custom property places the CSS orb, so both sit in the same spot.
    const offset = parseFloat(getComputedStyle(container).getPropertyValue('--orb-offset')) || 0;
    Object.assign(box, { width, height, offset, stale: true });
    wake();
  }

  function syncTheme() {
    const dark = root.classList.contains('dark');
    if (dark === inputs.dark) return;
    inputs.dark = dark;
    wake();
  }

  const themeObserver = new MutationObserver(syncTheme);
  const resizeObserver = new ResizeObserver(measure);
  const visibility = new IntersectionObserver((entries) => {
    const visible = entries.at(-1).isIntersecting;
    if (visible === onscreen) return;
    onscreen = visible;
    if (visible) resume();
    else pause();
  });

  canvas.addEventListener('webglcontextlost', fail, { signal: listeners.signal });
  gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: profile.antialias,
    depth: false,
    powerPreference: 'high-performance',
  });
  if (!gl) {
    fail();
    return stop;
  }
  renderer = createRenderer(gl, profile);

  const passive = { passive: true, signal: listeners.signal };
  window.addEventListener('pointermove', (e) => {
    inputs.x = (e.clientX / window.innerWidth) * 2 - 1;
    inputs.y = 1 - (e.clientY / window.innerHeight) * 2;
    inputs.has = true;
    wake();
  }, passive);
  window.addEventListener('scroll', wake, passive);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause();
    else resume();
  }, passive);

  syncTheme();
  measure();
  themeObserver.observe(root, { attributes: true, attributeFilter: ['class'] });
  resizeObserver.observe(container);
  visibility.observe(container);
  resume();
  return stop;
}
