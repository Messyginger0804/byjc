// The parts of motion and of the page shell that need script, for elements that are plain server markup.
// One instance per document, started by MotionProvider. The styles are in globals.css.

const WATCHED = '[data-reveal], [data-stagger]';
const isItem = (el) => el.dataset.reveal === 'item';

function show(el, delay = 0) {
  if (delay) el.style.animationDelay = `${delay}s`;
  el.setAttribute('data-shown', '');
}

/** Marks a `Stagger` and its items as shown. Items of a stagger nested inside it belong to that one. */
function showGroup(group) {
  const step = Number(group.dataset.stagger);
  const first = Number(group.dataset.staggerDelay ?? 0);
  group.setAttribute('data-shown', '');
  Array.from(group.querySelectorAll('[data-reveal="item"]'))
    .filter((item) => item.closest('[data-stagger]') === group)
    .forEach((item, i) => show(item, Number((first + i * step).toFixed(3))));
}

/** Sets `data-shown` on entrances as they scroll into view, also on elements added later (navigation, streaming). */
function revealInView() {
  const io = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting, intersectionRatio, intersectionRect } of entries) {
        const isGroup = target.hasAttribute('data-stagger');
        // On a short screen a tall section may never show a fifth of itself: half a screen of it is enough.
        const enough = intersectionRatio >= (isGroup ? 0.15 : 0.2) || intersectionRect.height >= window.innerHeight / 2;
        if (isIntersecting && enough) {
          io.unobserve(target);
          if (isGroup) showGroup(target);
          else show(target);
        }
      }
    },
    { threshold: [0, 0.05, 0.1, 0.15, 0.2] },
  );

  const watch = (el) => {
    if (el.hasAttribute('data-shown')) return;
    const group = isItem(el) && el.closest('[data-stagger]');
    if (!group) io.observe(el);
    else if (group.hasAttribute('data-shown')) show(el);
  };
  const scan = (node) => {
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    if (node.matches(WATCHED)) watch(node);
    node.querySelectorAll(WATCHED).forEach(watch);
  };

  const added = new MutationObserver((records) => records.forEach((record) => record.addedNodes.forEach(scan)));
  added.observe(document.body, { childList: true, subtree: true });
  scan(document.body);
  return () => {
    io.disconnect();
    added.disconnect();
  };
}

/** The pause button of the InsightBanner. An explicit resume holds until the pointer leaves the band. */
function pausableTicker() {
  const band = document.querySelector('.ticker-band');
  const button = band?.querySelector('button');
  if (!button) return () => {};
  const toggle = () => {
    const paused = band.toggleAttribute('data-paused');
    band.toggleAttribute('data-resumed', !paused);
    button.setAttribute('aria-pressed', String(paused));
  };
  const leave = () => band.removeAttribute('data-resumed');
  button.addEventListener('click', toggle);
  band.addEventListener('pointerleave', leave);
  return () => {
    button.removeEventListener('click', toggle);
    band.removeEventListener('pointerleave', leave);
  };
}

/** Moves the ScrollProgress bar in browsers without scroll-driven animations. */
function scrollProgressFallback() {
  if (window.CSS?.supports?.('animation-timeline: scroll()')) return () => {};
  const update = () => {
    const bar = document.querySelector('[data-scroll-progress]');
    if (!bar) return;
    const distance = document.documentElement.scrollHeight - window.innerHeight;
    bar.style.transform = `scaleX(${distance > 0 ? Math.min(window.scrollY / distance, 1) : 0})`;
  };
  window.addEventListener('scroll', update, { passive: true });
  return () => window.removeEventListener('scroll', update);
}

export function startMotion() {
  // The head script (layout.js) shows everything if this does not run in time.
  window.clearTimeout(window.__motionTimer);
  const parts = [pausableTicker(), scrollProgressFallback()];
  if ('IntersectionObserver' in window) parts.push(revealInView());
  return () => parts.forEach((stop) => stop());
}
