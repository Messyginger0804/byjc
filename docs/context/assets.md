# Images and fonts

## Budgets

`scripts/budgets/limits/w6.json`, checked by `node scripts/budgets/run.mjs` (see `scripts/budgets/README.md`):

- an image file is at most 300,000 bytes, unless it is listed under `allow` with its own limit;
- an image is at most 1920 px on its long edge, apart from those listed under `allowEdge`;
- no two images have the same bytes, apart from the named copies (`scripts/assets/duplicates.test.js` also checks
  across `public/` and `src/`);
- `public/` is at most 21,706,714 bytes in total, and the three font files together at most 76,578 bytes.

## Rules

- Never remove or rename a file under `public/`: published and draft posts name these paths in the database.
- A blog cover keeps its path, extension and aspect ratio when it is re-encoded.
- A replaced image under the same name can take up to a day to reach returning visitors. Use a new name when the
  change must be seen at once.
- Look at a re-encoded image next to the original at its display size, gradients and flat colours first. A small file
  that bands is not accepted. The bar is SSIM 0.97 on every channel (red, green, blue and alpha) at display size, not
  brightness alone, plus a look: palette PNGs can pass the number and still change eye, lip or skin colour.
- Check that the re-encode does not make the delivered image bigger: dithered palette PNGs can grow the AVIF the
  image optimizer produces.

`scripts/assets/similarity.js` returns `score` (brightness only) and `worstChannel`. Judge by `worstChannel`; `score`
alone passes visible colour damage. It reads a little higher than a Gaussian-window SSIM on low scores.

## What could not be shrunk

These are the `allow` entries of `w6.json`, the files over 300,000 bytes. Every smaller encode that was tried changed
the picture or saved under 5%.

- **Flat-shaded and illustrated PNG covers and collages** (`cyc.png`, `dsd2.png`, `react-hooks.png`, `shopify.png`,
  `vercelVScoolify.png`, `internship.png`, `AIimage.png`): palette PNGs shift eye, lip or skin colour, posterise
  shading or add speckle, with or without dithering. Dropping low bits and smoothing gave banding and colour patches on
  flat walls. They are recompressed losslessly (a few percent smaller) or left as they were.
- `serviceCollege.png`: palette versions banded or fell under 0.97. It is a truecolour PNG with light smoothing and two
  low bits dropped, less than half its old size.
- `react-hooks.og.jpg`, `shopify.og.jpg`: at quality 82 the worst channel scored 0.85 and 0.87, so these social cards
  need quality 92 and 90 without chroma subsampling.
- `marvin-meyer`: quality 80 scored 0.963 on its worst channel; it is kept at quality 91.
- `dsd2.webp`: quality 80 scored 0.947 on its worst channel; it is kept at quality 99.
- `paul-esch-laurent`: left as it was.
- **Fine detail in large photos** (`james-wiseman` at 6000x4000, `github.jpeg` at 2000x972): a 1920 px version does not
  reach 0.97 at display size even when lossless, so both keep their pixel size (`allowEdge`).

Also kept large or unchanged, though under the limit: `justme.png` and `ridingKeyboard.png` (lossless; a palette shifts
the colour of a hand or face), `tailwindcss.png` (full-quality dithered palette; the undithered one gives step bands),
`fadedcomputer`, `roman-synkevych` and `emile-perron` (quality 92, because 78 shows faint blocks and columns in dark
gradients), and `corsBlog.jpg` and `seo.jpg` (left as they were).

So `public/` is about 21.1 MB. A much smaller total needs new cover files (and a database update to name them) or
accepting visible loss. Several covers are also narrower than the post hero shows them on large high-density screens.

## Adding a blog cover

1. Make it at most 1920 px wide. Use JPEG (mozjpeg, quality about 82) for photos, and PNG only for flat art or text,
   as a palette PNG only if the colours and gradients still match by eye; otherwise recompress it losslessly.
2. Put it in `public/blog-images/`, keep it under 300,000 bytes, and set the post's image to `/blog-images/<file>`.
3. For a PNG cover, make the social card JPEG next to it and add the pair to `src/data/ogImages.json`
   (`"/blog-images/<name>.png": "/blog-images/<name>.og.jpg"`). Social crawlers fetch the file as it is, so the JPEG
   is what keeps a share preview small. `scripts/assets/ogImages.test.js` checks that both files
   exist and that the card is a JPEG. The post page's `getOgImageUrl` reads the mapping. Compare the card with the PNG; dark or saturated art may need quality 88-92 with
   `chromaSubsampling:'4:4:4'`. From the repository root:

   ```sh
   node -e "require('sharp')('public/blog-images/<name>.png').flatten({background:'#fff'}).resize({width:1200,withoutEnlargement:true}).jpeg({quality:82,mozjpeg:true}).toFile('public/blog-images/<name>.og.jpg')"
   ```

## Fonts

`src/app/fonts/` holds the latin variable fonts cut down to the weights the site uses: Manrope 400-800, Space Grotesk
500-700, JetBrains Mono 400-500. A weight outside a range renders at the nearest end of it. To widen a range, start
again from the Fontsource package named in `src/app/fonts/README.md` and cut it with
`fonttools varLib.instancer <file> wght=<low>:<high>` (needs `fonttools` and `brotli`), then update the `weight` in
`src/app/layout.js`.

## Code-only art

`src/assets/images/` holds WebP versions of art that only code imports. The PNG originals stay in `public/`.

The About collages are in `src/assets/images/timeline/` (WebP, under the same 300,000 bytes and 1920 px). They are served
as they are, with no resizing: tiles are about twice their drawn width (190 to 900 px), leads at most 1200 px.
`dsd-collage` and `cyc-collage` are 824 px copies of `dsd2.webp` and `cyc.webp` (quality 90, worst channel 0.97). The DFW logo
there is a raster on purpose: its source SVG holds live text, which would render in whatever font the visitor has.
