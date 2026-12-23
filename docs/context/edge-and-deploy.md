# Edge rules, images, Docker image and skipped deployments

What `src/proxy.js`, `next.config.js`, `vercel.json`, `Dockerfile`, `.dockerignore` and `scripts/vercel-ignore.sh` do
together. Items marked **unproven** have only been checked on the standalone server or in a test, not on Vercel.

## Which requests run the proxy

`src/proxy.js` is the login gate for `/admin`, the guard of the stored route handlers and of the paths below a post, and
the switchboard for the subdomains. Its `matcher` has seven entries:

1. `/(admin.*)` on every host: `/admin`, `/administrator`, and dotted forms such as `/admin/jokes.rsc` and
   `/admin/x.pdf`.
2. every path without a dot (not `/_next/`, not `/api/`), only on a host such as `github.byjc.dev`.
3. `/`, on the same hosts. It has its own entry because only the source `/` covers `/index.rsc` and similar.
4. `/feed.xml`, `/sitemap.xml` and what is under `/api/jokes/deck/`, on every host (three entries, next section).
5. `/blogs/:slug/:rest+`, two or more levels below `/blogs`, on every host ("Paths below a post").

Public pages of `www.byjc.dev`, `byjc.dev` and previews match nothing, so they come from the cache with no function run.

- Next reads the matcher at build time, so it must be written out as literals. The subdomain names therefore repeat
  `EXTERNAL_REDIRECTS`, `INTERNAL_REWRITES` and `resume`. **Adding a subdomain means adding it to both host patterns**;
  `src/proxy.test.js` compares them and fails otherwise.
- The host pattern copies the "more than two labels" rule of `proxy()`, so `github.a.byjc.dev` is handled as well.
- A page added under `/admin` is covered. An API route never is: it checks the session itself.
- Keep the subdomain table in the proxy. Redirects in `next.config.js` run before it, and would send
  `github.byjc.dev/admin` to GitHub instead of the login page.
- `/_next/data/<id>/admin/*` also matches, because Next adds that prefix to every matcher. Nothing is served there.
- **Unproven**: that Vercel reads the host pattern as Next's own server does. If it did not, a subdomain other than
  `resume` would show the home page. After the deployment, `curl -I https://github.byjc.dev/` must give a 308 to GitHub
  and `https://about.byjc.dev/` must show the About page.
- Budgets (`scripts/budgets/limits/w5.json`) check paths against the built matcher on a host, with Next's own matcher
  (`www.byjc.dev` unless a row names a `host`). `e2e/edge.spec.js` checks more hosts and paths the same way.

## Stored route handlers

A route handler that exports only `GET` and returns nothing from `generateStaticParams` is rendered on its first request
and stored under its path. Next stores **whatever that render answers**, for any method: a `POST`, `PUT`, `PATCH`,
`DELETE`, `OPTIONS` or `PROPFIND` that arrives while no fresh entry is stored (after a deployment, after a purge, after
the window) puts Next's own 405, 204 or 400 under the path. `GET` then gets that answer for the whole window, and a tag
or path purge does not remove it, because the stored answer has no tags. The route cannot defend itself: exporting a
second method makes the build's render throw. Reproduced on the standalone server, cold, purged and stale.

So the proxy answers for these paths, from the table `STORED_ROUTES` in `src/proxy.js`:

- `GET` and `HEAD` of the stored path (`/feed.xml`, `/sitemap.xml`, `/api/jokes/deck/1`) pass through unchanged.
- `OPTIONS` gets 204 with `Allow: GET, HEAD, OPTIONS`; `POST`, `PUT`, `PATCH` and `DELETE` get 405; anything else 400.
  These are the answers of the same route when it is not stored, without its `Vary` header.
- `TRACE` is the exception: Next cannot build a proxy request for it, so it answers 500 before `guardStoredRoute` runs.
  Nothing is stored and no route runs. That 500 is sent `no-store` and **without the security headers** of
  `next.config.js`, which the unstored route's 500 did carry. It is the same answer the old proxy gave `TRACE` on pages.
- Every other path under one of them (`/feed.xml/x`, `/sitemap.xml/index`, `/api/jokes/deck/2`) gets a short `no-store`
  404, so no 404 is stored per path. `/sitemap.xml/index` shares the root's cache entry, so this also protects the root.
  Three exceptions, because Next changes the path before the proxy ("Paths below a post"): `/api/jokes/deck/1.rsc`,
  `/api/jokes/deck/...rsc` and `/feed.xml/...rsc` (and the sitemap's) pass, and the route stores one 404 under each. The
  real entries are not affected.

**To add a stored route**: one line in `STORED_ROUTES` and one matcher entry. `src/proxy.test.js` fails for a route
handler under `src/app` that mentions `generateStaticParams`, has `export *`, or declares `dynamic = 'force-static'` (or
`'error'`) or `revalidate`, and is neither in the table nor in the test's list of safe routes (which never covers a path
with a dynamic segment). It reads only the handler file: check a config that comes from a layout or from
`generateSitemaps` by hand. A handler with no dynamic segment that `next build` prerenders is safe:
Next answers 405 before the handler runs, also after a purge (checked on `/api/resume/download`). A nested dynamic path
needs more than the one allowed `path` per entry.

Cost: the matcher cannot filter by method, so the proxy now runs for every request to these paths, cache hits too. On
the standalone server it added about 0.2 ms to a cached `GET /feed.xml` (median 0.64 to 0.83 ms and 0.73 to 0.96 ms,
1000 requests each, loaded machine). On Vercel it is one more proxy invocation per request to them.

**Ship gate, not proven on Vercel**: whether the poisoning happens there, and whether the proxy runs before Vercel's
cache. On a preview, right after it is deployed: `curl -i -X POST <preview>/feed.xml` must be a 405 with an empty body,
then `curl -i <preview>/feed.xml` a 200 with `content-type: application/xml`; the same for `/sitemap.xml` and
`/api/jokes/deck/1` (JSON). Repeat the `GET` after the stored window has passed once, since Vercel may render a root
catch-all as `/index`.

## Paths below a post

`/blogs` is `src/app/blogs/[[...index]]`, so without a guard `/blogs/a/b` reaches that page and is stored as a 404 of its
own (six files, about 106 kB, on the standalone server), for any number of such paths. The proxy answers them with a
`no-store` 404, also file names such as `/blogs/a/b.png`. On a handled subdomain other paths keep their redirect.

**The proxy does not see the path the router uses.** Next's own server works in this order:

1. `//`, `\` and a final `/` are redirected, `.` and `..` segments (also `%2e`) are resolved. For
   `/_next/data/<build id>/<path>.json` the path is taken out. The result is the path the matcher tests and, later, the
   path the router matches. The matcher also tests it percent-decoded.
2. For the proxy, a final `.rsc` is cut off and a `.` or `..` that this leaves is resolved: `/blogs/a/.rsc` arrives as
   `/blogs/a/`, `/blogs/a/...rsc` as `/blogs/`. The `rsc` and prefetch headers are removed.

Step 2 changes only the last segment, so a deeper path can lose its last segment but never arrives as
`/blogs/<one segment>`. The guard (`BELOW_A_POST`) therefore lets only that form through and refuses everything else under
`/blogs/`. Do not turn it into a list of refused spellings. `src/proxy.test.js` sends the forms through Next's own
adapter; `e2e/deep-paths.spec.js` sends them to the built server and checks that no file is stored.

A deeper route file (`blogs/[slug]/[...rest]`) would close this in the router, but Next lists deeper routes first for
Vercel, and it would match the segment prefetches below.

A segment prefetch of a post has the name `/blogs/<slug>.segments/<name>.segment.rsc` inside Next. The standalone server
receives these prefetches as a header on the post's URL, so there such a path is refused like any other. When `VERCEL` is
set, `<slug>.segments/<name>.segment` passes with any name, also one with slashes (`SEGMENT_PREFETCH`): a 404 would break
the click on a post, and a stored entry for a made-up name does less harm. Paths under `.segments/` that do not end in
`.segment` or `.segment.rsc` are refused.

**So with `VERCEL` set the guard does not bound these paths.** Next's router takes the form for a prefetch only with the
final `.rsc` (`build/adapter/build-complete.js`), and the proxy never sees that ending: a path sent without it is an
ordinary deeper path, passes as well, and can be stored as its own 404 (seen on the standalone server with `VERCEL=1`; not
tested on Vercel). Allowing only known names or a few levels would not bound them either, because any slug can stand in
front. The number of entries is as unlimited as that of unknown slugs, see below. `e2e/home-warm.spec.js`
compares the shape with the paths the server stored, so a Next upgrade that changes it fails there. **Unproven**: whether
Vercel gives the proxy such a path at all. On a preview, click from `/blogs` to a post and check that no `.segments`
request answers 404.

An unknown slug one level down (`/blogs/<slug>`, `/categories/<slug>`) is still stored as a 404, one entry per slug and
without a limit on their number: six files, about 110 kB for a post and 74 kB for a category. **This is a known, open
risk, not a bound**: on a self-hosted server somebody who asks for many made-up slugs fills the disk. The window (at most
an hour) and a purge only mark an entry as old; a new container removes the files. For posts it was so before; for
categories it came with storing the category pages. Category slugs come from the tags of the published posts, so neither
the matcher nor the build knows them, and a stored page cannot answer one request without being stored: Next answers
500 ("Page changed from static to dynamic").

## Redirects

Targets are on `https://www.byjc.dev`, the canonical host; `byjc.dev` itself redirects there, which used to cost a
second step. `resume.byjc.dev` is the exception handled in `next.config.js`: `/` goes to `/resume` and any other path to
`/resume/<path>`, both 307. The `resume` branch in the proxy is only reached on other hosts named `resume.*`.

## Resume

`/api/resume/download` is a prerendered route (`force-static`): it reads `public/assets/resume.pdf` at build time, so a
download runs no code. `outputFileTracingExcludes` keeps the file out of the server output; the `tracedPublic` budget
fails if any file of `public/` returns there. Header rules in `next.config.js` give both paths `noindex, nofollow` and an
hour of caching. Methods other than `GET` and `HEAD` answer 405 (`OPTIONS` too, formerly 204), and `Range` is ignored.
It is not a rewrite to the file: Next's own server answers any other method, and a `Range` beyond the end, on a file in
`public/` with 500. `/assets/resume.pdf` itself still does that, like every public file.

**Unproven**: that Vercel keeps `Content-Disposition` and `X-Robots-Tag` on it. Check a preview with
`curl -I <preview>/api/resume/download`. If one is missing, remove `dynamic` and the `outputFileTracingExcludes` entry, and
set `tracedPublic` in `w5.json` to 1 file and the size of the PDF: the route then runs for each download.

## Images

- `deviceSizes` stops at 1920 px. A request for 2048 or 3840 (an old cached page) gets a 400.
- `qualities: [75]`: a `quality` prop with another value is rounded to 75 when the page is rendered, with a warning in
  development. A hand-written `/_next/image?...&q=80` gets a 400.
- `minimumCacheTTL` is one day. The standalone server tells the browser the same, so a file replaced under its old name
  stays visible for up to a day. Give a changed image a new name to show it at once.
- `/blog-images`, `/about-images` and `/assets/(home|mes|brands|recommendations)` are sent with
  `public, max-age=86400, stale-while-revalidate=604800`. Not `immutable`, for the same reason. The standalone server
  answers a missing file there with `no-store`; **unproven** on Vercel, where a cached 404 would hide a new image.
- **Unproven** on Vercel: that it sends these headers for static files, and what they do to the optimized variants.

## Docker image

- `.dockerignore` is an allowlist. A new file the build needs has to be added there; the build fails without it. Env
  files, test files, nested `node_modules` and `.next` are left out inside the allowed folders too, and so are local
  database exports under `db/` (`backup-*.sql`, `*.dump`, `*.backup`): they may hold production data.
- Cache mounts keep npm's downloads and `.next/cache/turbopack` between builds. Do not mount all of `.next/cache`: the
  data cache in it would put old posts into the prerendered pages of a new image.
- The build deletes the image codecs for glibc and WebAssembly. The base image is Alpine (musl); **with a glibc base,
  remove that step**, or images fail.
- `NODE_COMPILE_CACHE` points to a folder filled by starting the server once during the build. Measured on Node 26.14
  Alpine, 40 pairs of starts: 19% less start CPU (median), 3 MB more image, 4 MB more memory.
- `experimental.preloadEntriesOnStart: false` was tried and left out. It cut start CPU by a third and idle memory from
  105 to 96 MB, but the first request to `/` took 88 instead of 47 ms (8 starts each, ranges do not overlap).

## Skipped deployments

`vercel.json` runs `scripts/vercel-ignore.sh` before a build (`ignoreCommand`). Exit code 0 skips the deployment, 1
builds it. Every deployment empties the page cache, so a production deployment is skipped when all files changed since
the last one are documentation, tests, workflows, hooks, `scripts/perf/`, `scripts/budgets/`, `tools/lighthouse/` (used by CI only) or Markdown outside `src/`
and `public/`.

It builds in every other case: a preview (Lighthouse waits for it), no known previous commit, a previous commit that is
not in Vercel's shallow clone, the same commit again, an empty commit, or a git error. Files are compared without rename
detection, so a source file moved into `docs/` counts as changed.

To deploy although only documentation changed since the last deployment (for example to apply a changed environment
variable), set `FORCE_BUILD=1` for Production, redeploy, and remove it again.

**Unproven**, taken from Vercel's documentation; the project's settings cannot be read from this repository:

- `ignoreCommand` in `vercel.json` replaces an "Ignored Build Step" set in the dashboard, and `git` and `sh` are there.
- `VERCEL_GIT_PREVIOUS_SHA` is the commit of the last successful deployment of the branch, so skipped ones add up.
  After an instant rollback it may name a deployment that is no longer live.
- `VERCEL_ENV` and the project's variables are set while the command runs, and a redeploy from the dashboard runs it.
- A skipped deployment sends no `success` status, so "After deploy" does not run. The Lighthouse run of a push to
  `main` measures the live site either way.
