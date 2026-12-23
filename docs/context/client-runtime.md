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
  top of the page to the cover: change it when the height of the header, the ticker or the post page's padding changes.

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

## Carousel and ticker

- `SlideShow` is a scroll-snap track: swiping is the browser's. Slides other than the current one are `inert`.
  After each change a hidden live region holds all text of the new slide; it is empty until the first change.
  `SlideShow` can render its first slide on the server, but `/portfolio` loads both carousels with `ssr: false`, so
  that page's HTML holds neither: the first slide is rendered in the browser. Importing them directly in `Portfolio.js` (still a client component, so the data is
  not sent twice) puts both first slides in the document and saves two script requests, but takes the raw HTML from
  316,955 to 331,826 B, over the 324,676 B limit in `scripts/budgets/limits/w9.json`. Removing `'use client'` as well
  gives 342,949 B.
- `InsightBanner` is server markup, so each element in it is paid for in the HTML and again in the page data. The
  diamonds are a CSS pseudo-element for that reason. Its pause button is handled in `features.js`.

## Checks

`e2e/shell.spec.js` covers entrances, theme, links, header logo, scroll-driven styles, menu, contact dialog, carousel
and ticker on a production build. Only unit tests cover sending the contact form (`ContactForm.test.jsx`) and the
script fallback of the progress bar (`ScrollProgress.test.jsx`). `scripts/budgets/limits/w8.json` limits first-load JavaScript per route and the total CSS.
