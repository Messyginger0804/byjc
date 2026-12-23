# Hero orb

The orb on the home page and the 404 page: a CSS orb in the HTML, replaced by a WebGL2 scene where that is allowed.
It is drawn by our own code (about 500 lines and the shaders). It used three.js and @react-three/fiber until December 2026.

## Files (`src/components/Three/`)

| File | Job |
|---|---|
| `HeroCanvas.jsx` | CSS orb, portrait, the decision to load the scene, fallback when it fails |
| `LazyHeroCanvas.jsx` | the same component as its own chunk, for `src/app/not-found.js` |
| `capabilities.js` | the rules for that decision, and the quality per screen class |
| `HeroScene.jsx` | lazy-loaded React wrapper: a `<div>` and one effect |
| `orb.js` | canvas, inputs, frame loop, pausing, context loss |
| `renderer.js` | WebGL calls |
| `motion.js`, `math.js` | animation state and matrices, no DOM or WebGL |
| `geometry.js` | sphere and halo data |
| `shaders.js` | GLSL |

## When the scene runs

- Never with reduced motion, `Save-Data` or without WebGL2. The CSS orb stays.
- Loaded when the browser is idle. On small screens and coarse pointers only after the first interaction.
- The CSS orb is hidden once the second frame has been drawn. A shader that does not build or a lost context removes
  the scene and shows the CSS orb again; it is not retried until the component mounts again.
- Turning on reduced motion while it runs removes the scene.
- Nothing is drawn while the hero is offscreen or the tab is hidden, and that time does not count for the animation.
- **Frame rate:** every display frame until 2 seconds after the last pointer move, scroll, theme or size change, then
  30 a second. Motion depends on time, not on frames, so its speed is the same.
- Shaders compile in the background where `KHR_parallel_shader_compile` exists.

`shouldEnable3D` probes WebGL2 with a throwaway context. A canvas keeps its context for life and the scene gives its
context up on unmount, so each start creates a new canvas. React runs effects twice in development; reusing the canvas
would hand the second run a lost context.

## What the picture depends on

The scene replaced three.js r187 and fiber 9.8, and has to look the same. Kept on purpose:

- **Colour:** the shaders write sRGB values straight to the canvas. No colour-space conversion, no tone mapping.
- **Canvas:** alpha, premultiplied (the browser's default), antialiased, cleared to transparent, `high-performance`.
- **Blending:** the shaders write straight alpha. Normal is `SRC_ALPHA, ONE_MINUS_SRC_ALPHA` for colour and
  `ONE, ONE_MINUS_SRC_ALPHA` for alpha; additive is `SRC_ALPHA, ONE` and `ONE, ONE`. Glow and halo are additive while the
  theme blend is over 0.5 and normal under it; the orb is always normal.
- **Order:** glow, orb, halo, and inside the orb the triangle order of three's `IcosahedronGeometry`. Without depth
  writes both show in the picture.
- **Back faces** of the orb are culled.
- **Camera:** 40 degrees vertical, 5.2 units away, near 0.1, far 30. Rotations are in XYZ order.
- **Point size** comes from the shader alone (`uSize * uPx * 5 / distance`), with `uPx` the clamped pixel ratio.
- **Pixel ratio** is clamped to the profile's `dpr`. The buffer size is rounded down but the viewport is rounded to the
  nearest pixel, as three does; with a fractional height they differ by one row.
- **Time:** a frame advances at most 50 ms. The theme blend starts at dark on every page, so a light page fades from
  dark to light in the first second.

Changed, without an effect on the picture:

- No depth buffer: nothing ever wrote to it.
- The sphere is indexed. Vertices are shared inside each of the 20 faces, so the vertex shader, which evaluates noise
  nine times, runs for 25,500 vertices instead of 144,060 on desktop.
- `normalMatrix` is the upper part of the model-view matrix. That is only right while every scale is even.
- The canvas does not take pointer events. Fiber's wrapper did, and lay over the hero's right side.

## Changing it

- Tests: `src/components/Three/*.test.js(x)` (a stub WebGL context) and `e2e/hero.spec.js` (real rendering in software,
  with a stopped clock, so frame counts do not depend on the machine). The picture test reads the canvas between the
  draw calls (glow, orb, halo), because the glow alone covers most of it: changing the order or the kind of draw call,
  or the orb's size, place or opacity, means changing that test too.
- Budget: `scripts/budgets/limits/w7.json` refuses the two libraries. `hero.spec.js` keeps the scene's chunk under 15 kB
  gzip and out of the page's HTML.
- To compare pictures, stop the clock (`page.clock`), step it to the same `uTime` in both builds and take the
  screenshots with `animations: 'disabled'`. Pixels then match to 3/255 at most. A few milliseconds of difference in
  time already move about half a percent of the pixels by more than 8/255. At 30 frames a second the eased pointer
  position is slightly different from 60 (0.3% of the pixels around the orb), which is expected.
- `next/dynamic` called from a server component does not split off a client component. That is why
  `LazyHeroCanvas.jsx` is a client file; importing `HeroCanvas` in `not-found.js` puts it on every route.
