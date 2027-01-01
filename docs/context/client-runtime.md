# Client runtime: page shell, motion, links, contact form

What runs in the browser on every page, and the rules that keep it small. No animation, toast or e-mail library is
used: `scripts/budgets/limits/w8.json` forbids importing `motion`, `react-toastify` and `@emailjs/browser` in `src/`.

## Entrances (`src/components/Motion/`)

- `Reveal` and `Stagger` render plain server markup with `data-reveal` / `data-stagger`. The styles are under
  "Entrances" in `globals.css`.
- An element is hidden only while `<html>` has the class `motion` and it has no `data-shown`. The inline script in the
  head of `layout.js` adds the class. So without JavaScript, everything is visible.
- `features.js` (started once by `MotionProvider`) sets `data-shown` when a section scrolls into view, also for content
  added later by a navigation or streaming.
- If `features.js` has not started after 4 seconds, the head script removes the class and everything shows.
- The hidden opacity is 0.001, not 0: an element at 0 does not count for Largest Contentful Paint.
- All hiding and moving rules sit inside `prefers-reduced-motion: no-preference`. With reduced motion nothing is hidden
  and nothing moves.
- Page change: `template.js` adds `page-enter` after the first page only, so a first load is not delayed.
- `ScrollProgress` and `ParallaxMedia` are scroll-driven CSS. The bar has a script fallback; the cover simply stands
  still where `animation-timeline` is missing. The cover's start (`--top` in `.parallax-media`) is the distance from the
  top of the page to the cover: change it when the height of the header, the highlights strip or the post page's padding changes.

## Head script

Raw inline `<script>` in `layout.js`, so it runs before the first paint: the stored theme or else the system's, and the
`motion` class. `next/script` puts it in a queue that runs only when Next's own files have loaded, and a dark page
then starts light.

## Links (`src/components/Navigation/SiteLink.jsx`)

- Header, menu and footer use `SiteLink`. Light pages are prefetched when the link is on screen. The page data of `/` and
  `/portfolio` is large, so those two are prefetched only when a visitor points at, touches or focuses the link.
- **Header links are absolute on purpose.** The site also answers on subdomains, where `/` is another page
  (`about.byjc.dev/` shows `/about`), so a relative `/` would not lead home. The origin comes from
  `NEXT_PUBLIC_PROD_URL` at build time; a build made for another origin loads whole documents on every click.
- The header logo is `loading="eager"` with `fetchPriority="low"`: React preloads any other eager image, and that
  preload would compete with the page's main image.
- The active link is compared after hydration with care: a regenerated home page is rendered for `/index`
  (see errors.md).

## Loaded on first use

The phone menu (`MobileMenu.jsx`) and the contact dialog (`ContactDialog.jsx`) are separate files, requested when the
visitor points at or focuses their button. If the file does not load, the menu button goes to the footer links (the
next tap tries again) and the contact button to `/contact`. `e2e/shell.spec.js` covers both.

While a file is still loading, the button is `aria-busy` and the request can be given up: Escape, a second
activation, following a link (before the new page has arrived), a route change or leaving the page. A given-up request does nothing when its file arrives or fails, so it
cannot open over, scroll or replace the page the visitor went to. Each button numbers its requests and acts only on the
latest one; `useCancelWhilePending` listens for Escape and for links while it waits. The browser's Back button gives
the request up only once the route has changed. The `*.pending.test.jsx` files and `e2e/shell.spec.js` cover it.

## Contact form

`sendContactForm.js` makes the request that EmailJS's SDK 5.0.3 makes for `sendForm` (same fields, same endpoint).
Success and failure appear in the form itself as `role="status"` and `role="alert"`. Tests replace `fetch`; no test may
send a real message.

## Highlights: the star strip

`layout.js` renders `Portfolio/StarBanner` under the header: the facts of `bannerStuff` as pills floating in zero
gravity over a starfield.

| File (`src/components/Portfolio/`) | Job |
|---|---|
| `StarBanner.js` | region, list, canvas, the two buttons; pause state; decides when to load the rest |
| `starStrip.js` | lazy chunk: frame loop, pointer, which facts float, pausing, cleanup |
| `starPhysics.js` | capsule collisions, drift, capacity; no DOM |
| `starField.js` | canvas drawing: stars, warp, pop dust |

- Server HTML holds each fact once, as a static row that scrolls sideways. The script only sets styles and `data-on`
  on those items, so all facts stay in the accessibility tree; the ones waiting are at opacity 0. No item is focusable:
  dragging and popping are pointer extras.
- The chunk is requested when the browser is idle, never with reduced motion (the list wraps instead). A change of the
  setting starts or removes it.
- The frame loop stops while paused, offscreen or in a hidden tab. Theme, resize and font changes redraw once.
- The height is fixed (6rem, from 640 px 7rem) so that nothing shifts. Bubbles keep clear of the buttons' width.
- `capacity` only caps how many float at once (3 to 7, by width); what fits decides the number. On phones it is 1 to 3,
  fewer while a long fact is up. The oldest gives way every 3.5 s. A wide fact with no room lets narrower ones go
  first for four turns, then room is made for it; it can then give way again in under a second.
- Popping the fact that says "Star Trek" starts the warp.
- Its styles are `.star-*` in `globals.css`. The total CSS is close to the `w8.json` limit: keep additions small.
- `hero.spec.js` looks for its canvas inside `main`, because this strip has one too.

## Carousel

- `SlideShow` is a scroll-snap track: swiping is the browser's. Slides other than the current one are `inert`.
  After each change a hidden live region holds all text of the new slide; it is empty until the first change.
  `SlideShow` can render its first slide on the server, but `/portfolio` loads both carousels with `ssr: false`, so
  that page's HTML holds neither: the first slide is rendered in the browser. Importing them directly in `Portfolio.js` (still a client component, so the data is
  not sent twice) puts both first slides in the document and saves two script requests, but takes the raw HTML from
  316,955 to 331,826 B, over the 324,676 B limit in `scripts/budgets/limits/w9.json`. Removing `'use client'` as well
  gives 342,949 B.

## Checks

`e2e/shell.spec.js` covers entrances, theme, links, header logo, scroll-driven styles, menu, contact dialog, carousel
and the highlights strip on a production build. Only unit tests cover sending the contact form (`ContactForm.test.jsx`) and the
script fallback of the progress bar (`ScrollProgress.test.jsx`). `scripts/budgets/limits/w8.json` limits first-load JavaScript per route and the total CSS.
