# Content markup: icons, dates, images

## Icons

Icons are `<symbol>`s in two files under `src/assets/icons/`, drawn with `<Icon name="..." />`
(`src/components/Elements/Icon.js`). Pages carry a `<use href>` per icon instead of the shapes, which keeps the HTML,
the server component payload and the client bundle small. The files are hashed and cached for a year.

- `sprite.svg` holds what the home page draws; `sprite-more.svg` holds the rest, and `Icon.js` lists those names.
  `/` requests the first only, `/portfolio` both. When the home page's picks (`Home/Stack.js`) change, move symbols
  between the files and update that list.
- An icon takes the text colour and is `1em` wide. Override with CSS (`text-2xl`, `fill-[#5865F2]`) or `size`.
- It is `aria-hidden`: name the link or button around it.
- To add one, add a `<symbol id="..." viewBox="...">` to the right file. Leave `fill` off so CSS can colour it. A
  shape drawn with strokes needs `stroke="currentColor"` on the symbol, because `Icon` sets no stroke. Page CSS cannot
  select anything inside a symbol.
- Round path data before adding it: the existing shapes are on a grid of at most 0.1 px when drawn 48 px wide (no
  decimals for a 512 or 1024 view box, one for 128 and 256, two for 24), with relative commands. Raw exports cost
  about 40% more bytes and break the budget.
- A few icons on a page that shows no others are inline instead (the header's Discord in `Socials/Index.js`, the
  buttons in `Portfolio/Avator.js`), so those pages download neither file.
- The references must stay same-origin: browsers do not load a `<use>` target from another origin, so an
  `assetPrefix` on another host would blank every icon.
- The licences of the icon sets are named in a comment at the top of `sprite.svg`.
- Checks: `Elements/Icon.test.jsx` (each `<use>` points at the file that has its symbol, the home page's file holds
  only its icons, no symbol is unused) and `e2e/markup.spec.js` (every icon draws under the content security policy
  in both themes, and which pages request which file).

## Why two external files

Measured on `/` and `/portfolio` with post cards, brotli 11, document plus icon files on a first visit:

| Layout | `/` | `/portfolio` |
|---|---|---|
| Icons inline as `react-icons` (before the sprite) | 41,567 B | 45,084 B |
| One sprite, path data as exported | 46,489 B | 45,067 B |
| One sprite, rounded (*) | 40,439 B | 39,017 B |
| Two sprites, rounded (current) | 36,958 B | 39,640 B |
| Symbols inlined once in each document, rounded (*) | 37,398 B | 39,359 B |

(*) Modelled without the licence comment, which adds about 200 B to a file.

Inlining the symbols in the document loses on later views and prefetches, which then carry the shapes every time:
37,398 B for `/` and 39,359 B for `/portfolio`, against 26,652 B and 25,299 B with external files. Against a single
file, two cost `/portfolio` one more request and a few hundred bytes, and save `/` about 3.5 kB.

## Dates

Print dates with `src/lib/formatDate.js`: `formatPaddedDate` on post cards, `formatShortDate` on the post page, in
comments and in the admin comment list. The
zone is fixed to `America/Chicago`, so a server in UTC and a browser anywhere print the same day.

## Images imported by code

Art that only code shows is imported (`import photo from '...'`), so it is served under a hashed name and stays in
the browser cache across deployments. The three art images come from the WebP copies in `src/assets/images/`
(see `assets.md`); the hero cutout and the recommendation photos are imported from `public/`.

## Budget

`scripts/budgets/limits/w9.json` limits the HTML of `/` and `/portfolio` and forbids all of `react-icons`
and `date-fns`: dates go through `src/lib/formatDate.js`. `limits/w9b.json` limits the icon files each of the two pages
downloads, as file sizes.
