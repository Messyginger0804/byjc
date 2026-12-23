# Budgets

Checks a finished build and the files in the repository against limits. The values are sizes, names and render
modes, never timings, so the answer is the same on a busy machine.

```sh
npm run build
node scripts/budgets/run.mjs                 # every limits/*.json; exit code 1 when a limit is broken
node scripts/budgets/run.mjs --report        # print the measured values, check nothing
node scripts/budgets/run.mjs path/to.json    # only the named limits files
node scripts/budgets/run.mjs --root <dir>    # check another checkout or a scratch copy (default: this checkout)
```

Build without a database, as CI does (`DATABASE_URL` on a closed port, empty `POSTGRES_URL`), so prerendered
pages and their sizes do not depend on the data of the day.

## Limits files

One JSON file per area in `limits/`. Every key is optional. All files are checked, and each limit counts on its
own. An unknown key, a value of the wrong type (`"300kB"` where a number belongs) or a section or entry that sets
no limit (`"html": {}`, or a file that holds nothing but a note) is an error, so a typo cannot switch a check off.

Sizes are bytes. A size limit is an object that names one or more of `raw`, `gzip` (level 9) and `brotli`
(quality 11): `{ "gzip": 180000 }`. A limit on an existing number is the measured value plus 3%.

```json
{
  "note": "free text, ignored",
  "firstLoadJs": { "/about": { "gzip": 190000 } },
  "lazyChunks": { "maxBytes": { "gzip": 15000 } },
  "routes": { "/about": { "mode": "static", "minRevalidateSeconds": 300 } },
  "html": { "/about": { "raw": 120000, "brotli": 14000 } },
  "css": { "maxTotalBytes": { "raw": 200000 } },
  "fonts": { "maxTotalBytes": 90000 },
  "files": [
    {
      "name": "public",
      "dir": "public",
      "match": "\\.(png|jpe?g|webp|avif|gif|svg|pdf)$",
      "maxFileBytes": 300000,
      "allow": { "public/blog-images/cover.png": 650000 },
      "maxEdgePx": 1920,
      "allowEdge": ["public/assets/panorama.jpg"],
      "maxTotalBytes": 11000000,
      "maxFiles": 120,
      "uniqueContent": true,
      "allowDuplicates": [["public/a.png", "public/b.png"]]
    }
  ],
  "tracedPublic": { "maxFiles": 0, "maxBytes": 0 },
  "forbiddenImports": ["three", "@react-three/fiber"],
  "images": { "forbiddenWidths": [2048, 3840] },
  "proxyMatcher": [{ "path": "/blogs", "matches": false }, { "path": "/blogs", "host": "blogs.byjc.dev", "matches": true }],
  "dockerContext": { "excluded": [".env", ".env.local", "src/.env"] }
}
```

| Key | Read from | Passes when |
|---|---|---|
| `firstLoadJs` | `.next/diagnostics/route-bundle-stats.json` | the chunks a route loads before it is interactive, summed, are within the limit. The route `*` applies to every route. |
| `lazyChunks.maxBytes` | `.next/static/**/*.js` outside every first load (the legacy polyfill file is left out) | each such file is within the limit |
| `routes` | `.next` manifests | `mode` is the most dynamic mode allowed (`static` before `ssg` before `dynamic`); `minRevalidateSeconds` is the shortest window allowed for a prerendered or ISR route (no revalidation counts as infinite) |
| `html` | `.next/server/app/<route>.html` | the prerendered document is within the limit |
| `css.maxTotalBytes` | `.next/static/**/*.css`, summed | within the limit |
| `fonts.maxTotalBytes` | `.next/static/**/*.woff2`, summed (a number, not an object) | within the limit |
| `files` | a directory of the checkout, recursively | see below |
| `tracedPublic` | every `*.nft.json` trace of the server | the number and size of files under `public/` that the server functions carry are within the limit |
| `forbiddenImports` | `src/**/*.{js,jsx,mjs,ts,tsx}` without tests | no file imports the package or a path inside it |
| `images.forbiddenWidths` | `.next/images-manifest.json` | the image optimizer offers none of these widths |
| `proxyMatcher` | `.next/server/functions-config-manifest.json` | the proxy matcher matches, or does not match, the path as stated, on `host` (default `www.byjc.dev`); read with Next's own matcher, `has` conditions included |
| `dockerContext.excluded` | `.dockerignore` | each path is kept out of the Docker build context |

Route names are the App Router paths (`/`, `/blogs/[slug]`, `/feed.xml`). A trailing optional catch-all is left
out, so `/blogs/[[...index]]` is `/blogs`. A route named in a limit must exist.

Next records no revalidation window for a route that is rendered on demand (`generateStaticParams` returning
nothing), so `minRevalidateSeconds` fails for it; check such a route's `Cache-Control` in a browser test.

### `files` entries

| Field | Meaning |
|---|---|
| `name` | label in the messages (required) |
| `dir` | directory relative to the repository root (required) |
| `match` | JavaScript regular expression on the path relative to the root, case-insensitive; without it every file counts |
| `maxFileBytes` | limit for one file |
| `allow` | files with their own higher limit, as `path: bytes`; a path that is not there is an error |
| `maxEdgePx` | longest width or height of a PNG, JPEG, WebP, AVIF or GIF |
| `allowEdge` | files that may be larger than `maxEdgePx`; a path that is not there is an error |
| `maxTotalBytes`, `maxFiles` | limits for all matched files together |
| `uniqueContent` | `true` fails on two matched files with the same bytes |
| `allowDuplicates` | groups of paths that may share their bytes |

Paths are relative to the repository root and use `/`.
