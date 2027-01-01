// The canvas behind the bubbles: stars in three depths, the warp, and the dust of a popped bubble.

const DARK = ['#6b9bff', '#a78bfa', '#ffdb4d', '#e8e9ee'];
const LIGHT = ['#3568bd', '#7c3aed', '#a87400', '#3568bd'];
const WARP = 1.5; // seconds

export function createField(canvas, random = Math.random) {
  const ctx = canvas.getContext('2d');
  const stars = Array.from({ length: 130 }, (_, i) => ({
    x: random(), y: random(), depth: i % 11 === 0 ? 2 : i % 3 === 0 ? 1 : 0,
    tint: Math.floor(random() * 4), phase: random() * 7, rate: 0.8 + random() * 2.2,
  }));
  let dust = [];
  let width = 0;
  let height = 0;
  let time = 0;
  let warp = 0;

  const disc = (x, y, r) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  /** A four-pointed sparkle. */
  const sparkle = (x, y, r) => {
    ctx.beginPath();
    ctx.moveTo(x - r, y);
    ctx.quadraticCurveTo(x, y, x, y - r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.quadraticCurveTo(x, y, x, y + r);
    ctx.quadraticCurveTo(x, y, x - r, y);
    ctx.fill();
  };

  return {
    resize(w, h, ratio) {
      width = w;
      height = h;
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
      ctx?.setTransform(ratio, 0, 0, ratio, 0, 0);
    },
    get warping() { return warp > 0; },
    startWarp() { warp = WARP; },
    burst(x, y) {
      for (let i = 0; i < 34; i += 1) {
        const angle = random() * Math.PI * 2;
        const speed = 40 + random() * 190;
        dust.push({ x, y, vx: Math.cos(angle) * speed * 1.4, vy: Math.sin(angle) * speed * 0.7, age: 0, tint: i % 4, size: 2 + random() * 4 });
      }
    },
    advance(dt) {
      time += dt;
      warp = Math.max(0, warp - dt);
      for (const p of dust) {
        p.age += dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= Math.exp(-3 * dt);
        p.vy *= Math.exp(-3 * dt);
      }
      dust = dust.filter((p) => p.age < 0.8);
    },
    draw(dark, lean = 0) {
      if (!ctx) return;
      const tints = dark ? DARK : LIGHT;
      const strength = warp > 0 ? Math.min(1, (WARP - warp) / 0.25, warp / 0.4) : 0;
      ctx.clearRect(0, 0, width, height);
      const span = width + 20;
      for (const s of stars.slice(0, Math.min(stars.length, Math.round((width * height) / 1100)))) {
        const speed = [2.5, 6, 12][s.depth];
        const x = ((((s.x * span - time * speed + lean * (s.depth + 1) * 5) % span) + span) % span) - 10;
        const y = s.y * height;
        const twinkle = 0.65 + 0.35 * Math.sin(time * s.rate + s.phase);
        ctx.fillStyle = ctx.strokeStyle = tints[s.tint];
        ctx.globalAlpha = twinkle * [0.55, 0.75, 1][s.depth] * (1 - strength);
        if (s.depth === 2) {
          sparkle(x, y, 3.5 + twinkle * 2.5);
          ctx.globalAlpha *= 0.12;
          disc(x, y, 5);
        } else {
          disc(x, y, s.depth ? 1.3 : 0.8);
        }
        if (!strength) continue;
        // Warp: each star runs out from the middle, over and over, and leaves a streak.
        const run = (time * (0.9 + s.depth * 0.5) + s.phase) % 1;
        const dx = x - width / 2;
        const dy = y - height / 2;
        const from = 0.12 + run * run * 2.4;
        const to = from + (0.08 + run * 0.7) * strength;
        ctx.globalAlpha = strength * Math.min(1, run * 2.5);
        ctx.lineWidth = 0.8 + s.depth * 0.7;
        ctx.beginPath();
        ctx.moveTo(width / 2 + dx * from, height / 2 + dy * from);
        ctx.lineTo(width / 2 + dx * to, height / 2 + dy * to);
        ctx.stroke();
      }
      for (const p of dust) {
        ctx.fillStyle = tints[p.tint];
        ctx.globalAlpha = 1 - p.age / 0.8;
        sparkle(p.x, p.y, p.size * (1.4 - p.age));
      }
      ctx.globalAlpha = 1;
    },
  };
}
