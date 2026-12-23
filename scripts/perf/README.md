# Performance harness

Measures the production build of this site on one machine: repository and build sizes, build time, server CPU,
memory, latency, SQL per request and browser page weight. It writes one JSON file per run and compares two of them.

It only ever talks to a database on `localhost`, `127.0.0.1` or `::1`. Every command refuses another host, a
`?host=` override in the URL, and a non-empty `POSTGRES_URL`, including one set in `.env.local`.

Needs about 1 GB of free disk space, Linux (`/proc`, `ss`), GNU time at `/usr/bin/time`, and Playwright's Chromium (`npx playwright install chromium`).

## Bench database

Use a throwaway Postgres 17 with statement statistics:

```sh
docker run -d --name byjc-perf-pg -p 127.0.0.1:55610:5432 \
  -e POSTGRES_USER=byjc -e POSTGRES_PASSWORD=byjc_perf -e POSTGRES_DB=byjc \
  postgres:17-alpine -c shared_preload_libraries=pg_stat_statements -c pg_stat_statements.track_planning=on

export POSTGRES_URL= DATABASE_URL=postgresql://byjc:byjc_perf@127.0.0.1:55610/byjc
npm run db:migrate
npm run perf:seed
```

`perf:seed` replaces its own rows on every run and restarts the ids, so the data is identical each time. If the
database holds rows it did not create it stops; `--reset` deletes every blog, comment, joke and rate-limit row first.
Without `pg_stat_statements` a run still works, and the SQL numbers are `null`.

The server also needs the settings in `.env.local`: `ADMIN_JWT_SECRET`, `BLOG_API_SECRET`, `ADMIN_PASSWORD`,
`TRUSTED_PROXY_PLATFORM=none`, `NEXT_PUBLIC_SITE_URL` and `NEXT_PUBLIC_PROD_URL` (`http://localhost:3410`), with
local-only values. Nothing else from the shell reaches the build or the server.

`NEXT_PUBLIC_PROD_URL` must be `http://localhost:<port>`, the origin the browser visits: the build writes it into the
header links, and a link to another origin is not prefetched and loads a whole document. The browser part refuses
any other value. A build measured with `--build-root` must have been made with it too.

`node scripts/perf/check-browser.mjs` shows that the bench browser resolves `localhost` and no other name.

## Run and compare

```sh
npm run perf:run -- --label before          # deletes .next, builds, measures everything
npm run perf:run -- --label after --out /tmp/after.json
npm run perf:compare -- before.json after.json > report.md
npm run perf:compare -- before.json         # absolute numbers of one run
```

| Flag | Default | Meaning |
|---|---|---|
| `--label` | `run` | Name in the result and the default file name |
| `--out` | `<temp dir>/byjc-perf-results/<label>.json` | Result file; a path inside the repository is refused |
| `--port` | `3410` | Port on 127.0.0.1; the run stops if it is taken |
| `--repeats` | `3` | Repeats of builds, checks and each route |
| `--requests` | `320` | Requests per route at concurrency 32; a quarter of it at concurrency 1, 1.25 times as warm-up |
| `--max-seconds` | `45` | Safety limit for each of those phases; reaching it adds a warning |
| `--build-root` | this checkout | Measure the build in another directory that holds `public/`, `.next/standalone` and `.next/static` |
| `--browser-runs` | `5` | Measured visits per page and profile |
| `--routes` | all | Comma-separated route keys from `lib/routes.mjs` |
| `--optional-routes` | none | Comma-separated paths measured as well, and skipped when the build answers 404 (a route an older build does not have) |
| `--schedule-seconds` | `30` | How far ahead the scheduled-post probe schedules its post |
| `--skip-build` | off | Use the existing `.next` (also skips lint and test timing) |
| `--skip-checks` | off | Skip lint and test timing |
| `--skip-load`, `--skip-browser`, `--skip-schedule`, `--skip-seed` | off | Skip that part |

With a build, the text that `next build` printed is saved next to the result as `<name>.build-output.txt`.

`perf:seed` takes `--posts`, `--jokes`, `--max-comments`, `--content-scale` and `--reset`. After seeding another size,
pass `--skip-seed` to `perf:run`, or it restores the default data.

## Method

- **Server.** `public/`, `.next/standalone` and `.next/static` are put together in a temp directory in the Dockerfile's
  order (read-only parts as hard links when it is on the same disk) and started with `node server.js`. Before each start everything under `.next` except `static/` is restored,
  because the server saves rendered pages and data there. A run warns if repeats of a cold request differ in status,
  cache state or statement count, which would mean the reset missed something.
- **One server per route and repeat.** So the cold numbers and memory belong to one route. Repeats are the outer
  loop, so a busy spell on the machine spoils one sample of many routes, not all samples of one.
- **Phases of a sample.** First request on a server that has served nothing (`cold`), a warm-up (not recorded), then
  closed-loop load at concurrency 1 and 32 over keep-alive connections. Phases are counted in requests, because how
  far V8 has optimized the server depends on requests served: with `/blogs` cut off after 64 requests instead of 480,
  the same code measured 28% more CPU per request. Readiness is a TCP connect, not a request.
- **CPU.** User plus system time of the server's process tree from `/proc`, read before and after the phase once the
  process is quiet, so background work such as revalidation is included. It counts the server only, not the database.
- **SQL.** `pg_stat_statements` is reset before each phase. `dbBytes` is what the server received on its database
  connections (from `ss`), which approximates database egress.
- **Expired pages** (`stale`): prerendered pages with a revalidate time are aged by a day before the start, so the
  first visit is served the old page and pays for rendering a new one.
- **Post sweep:** one request for each post on a warm server. This is the cost of rendering an uncached post without
  the module loading that dominates `cold`.
- **Browser.** Each visit has an empty browser cache and is measured until 2.5 s after `load`, without scrolling.
  Hosts other than `localhost` do not resolve. One extra first visit per page scrolls to the end and is kept apart as
  `firstVisit`; it fills the server's image cache, so its server CPU is the price of optimizing that page's images.
  Pages run in the listed order against one server, so an image shared with an earlier page is already cached.
- **Prefetches and API calls** are counted apart. A prefetch is an `_rsc` request that carries Next's prefetch
  header; a navigation, which also fetches RSC, is not one. Requests still open 2.5 s after `load` count with 0 bytes.
- **Repeat visit:** each measured visit is followed by one in the same browser context, so with a warm HTTP cache.
- **Idle:** main-thread and script time of 10 seconds on `/` after it has settled, with nobody touching it.
- **Slow phone:** the mobile profile at 1.6 Mbit/s, 150 ms round trip and four times slower CPU, 3 runs.
- **Click to heading:** a link is clicked on a settled desktop page and the time until the target's own `h1` is
  visible is taken in the page. The click comes without a hover, so it gets only what was prefetched while idle.
- **Scheduled post:** a post due in `--schedule-seconds` is inserted before the server's first request (a direct
  insert purges nothing). `/`, `/blogs`, `/categories/all`, the feed, the sitemap and the post are asked once before
  and twice after the publish time: the `s-maxage` of the first answer, whether it outlives the time left, and whether
  the post shows up. `live: false` means a server-side cache still held the old list 2 s after the publish time.
- **Rerender:** on the long post's server, after the load phases, a comment is posted and the post is asked again;
  CPU and SQL are recorded for both. The comment is deleted afterwards.
- **Document size:** each route's body compressed locally with brotli at quality 11. A CDN may use a lower level.

### Noise

Trust bytes, counts and statements first (they repeat exactly), then CPU per request, then latency. The browser
values that repeat are those taken at load; after scrolling, a prefetch or an image still in flight can differ by one
between runs. CPU per request
moves with the load on the machine, because busy neighbours share cores, cache and clock speed. A probe process
therefore repeats a fixed piece of work during every phase, and the `adjusted` CPU values are scaled by what that work
cost at the time (`probeMs`). On a machine at twice its core count in load, twelve samples of one route varied by 5.5%
(`/`) and 17.2% (`/api/blogs/[slug]`) as measured, and by 3.9% and 8.2% adjusted (standard deviation over mean).
The probe does not cancel a large difference in load: `/blogs` measured about 6 ms at a load average near 45 and 9.7 ms
near 135. So never compare with a result from another day. Keep the old build and measure both back to back:

```sh
mkdir -p /tmp/before/.next && cp -a public /tmp/before/ && cp -a .next/standalone .next/static /tmp/before/.next/
# change the code, then build it with the first perf:run
npm run perf:run -- --label after --skip-browser
npm run perf:run -- --label before --skip-browser --build-root /tmp/before
```

`perf:compare` warns when the probe differs by more than 5%. Three repeats give a narrow range, and a second run can
land outside it: two back-to-back runs of one build at a load average near 100 differed in their adjusted medians by
7% and 11% at concurrency 32, and by 15% and 2% at concurrency 1 (`/` and `/api/blogs/[slug]`). Treat CPU changes
below 15% as noise there, and any change inside the printed range. More `--repeats` narrow it down. A browser visit
fails some requests with `ERR_NETWORK_CHANGED` when a container starts or stops on the machine; that adds a warning. If
`generatorCpuPercent` is close to 100, the load generator was the limit, and throughput and latency mean nothing.

## Which numbers transfer to Vercel

| Transfers | Does not transfer |
|---|---|
| Client JS, CSS, font and image bytes, request counts | Absolute latency and requests per second: no CDN, network or cold function start here |
| Render modes and revalidate times | CPU of cache hits and static files: Vercel's CDN answers those without running the server |
| Cache-control headers set by the app | Compressed document size: this server uses gzip, Vercel's edge uses brotli |
| SQL statements and database bytes per render | Statements per request in steady state for routes the CDN caches through `s-maxage` |
| CPU per render (`cold`, `stale`, post sweep, dynamic routes), as a ratio | Memory in absolute terms: one long-lived process here, many functions there |

Software WebGL draws the 3D scene on the desktop home page, so its blocking and main-thread time are higher than on a
real GPU. Its script bytes are real.

## Production shape behind the seed

Measured on 2026-12-22 from the public API (the listing and four posts) plus the source of three published posts:

- 18 published posts, 2 of them in a featured slot, 3 to 6 tags each, and one local cover image each.
- Content of the seven posts that were measured: 4048, 5647, 5799, 6714, 6740, 13830 and 18977 bytes, with 4, 4, 4,
  18, 2, 17 and 21 fenced code blocks (sh, js, jsx, sql, yaml, liquid, env). None has an image in its body.
- Median title 42 characters, median description 137.

The seed gives those seven posts exactly these sizes. The other eleven were not fetched and use the median, 6714 bytes
with 4 code blocks. That may be high, because the sample includes the newest and longest posts. Comments (0 to 10 per
post) and jokes (300, ten of them ranked) are assumptions, not measurements.

`fixtures/sections.md` holds the template sections, taken from the three published posts. They are copied here because
`content/` is not in git.

## Result schema, version 2

Version 1 visited `127.0.0.1` while the header links pointed at `localhost`, so its page weights leave out the header
prefetches. `perf:compare` refuses to mix versions; measure the old build again with `--build-root`.

A repeated measurement is always `{ "median", "min", "max", "n" }`. Times are milliseconds, sizes are bytes, and names
ending in `Mb` are mebibytes. A part that was skipped is absent. The file is saved after every part; one without
`finishedAt` comes from a run that stopped early.

| Key | Content |
|---|---|
| `schemaVersion`, `label`, `startedAt`, `finishedAt`, `settings`, `warnings` | The run and its flags |
| `environment` | `commit`, `changedFiles`, `node`, `next`, `kernel`, `cpus`, `cpuModel`, `memoryGb`, `databasePort`, `loadAverageAtStart`, `loadAverageAtEnd` |
| `dataset` | `posts`, `comments`, `jokes`, `contentBytes`, `slugs` |
| `skippedRoutes` | optional routes the build does not have |
| `schedule` | `dueInSeconds`, `paths[path]`: `sharedMaxAge`, `secondsLeft`, `outlivesPublishTime`, `listedEarly`, `live`, `answers` |
| `build` | `cold` and `warm`: `wallMs`, `cpuMs`, `largestProcessRssMb` (GNU time), `treePeakRssMb` (sampled sum over processes, counts shared pages more than once); `routes`: `route`, `mode`, `revalidate`, `expire` |
| `repository` | `tracked`, `public`, `src` as `{ files, bytes }`, and the 25 `largest` files; `scripts/perf/` is left out |
| `sizes` | `standalone`, `static` (with `assets.js`, `.css`, `.other` as `raw`, `gzip`, `brotli`), `firstLoadJs` per route from Next's `route-bundle-stats.json` |
| `checks` | `lint` and `test`, same fields as a build |
| `probeMs` | CPU time of one probe round (`lib/probe.mjs`) in the concurrency 32 phases |
| `server` | `startMs`, `startupCpuMs`, `idleRssMb` over all starts |
| `postSweep` | `cpuMsPerPost`, `adjustedCpuMsPerPost`, `statementsPerPost`, `dbBytesPerPost`, `rssAfterMb` |
| `routes[key]` | `path`; `headers.cold` and `headers.warm`; `cold` and, for expiring prerendered pages, `stale`: `latencyMs`, `ttfbMs`, `cpuMs`, `adjustedCpuMs`, `probeMs`, `statements`, `dbTimeMs`, `dbBytes`, `wireBytes`, `bodyBytes`, `queries`; `c1` and `c32`: `requests`, `errors`, `rps`, `p50Ms`, `p90Ms`, `p99Ms`, `maxMs`, `ttfbP50Ms`, `wireBytes`, `bodyBytes`, `generatorCpuPercent`, `cpuMsPerRequest`, `adjustedCpuMsPerRequest`, `probeMs`, `statementsPerRequest`, `dbMsPerRequest`, `dbBytesPerRequest`; `memory`: `warmIdleRssMb`, `afterLoadRssMb`, `peakRssMb`; `document`: `rawBytes`, `gzipBytes`, `brotliBytes`; `rerender` (long post): `comment` and `page` with `latencyMs`, `cpuMs`, `adjustedCpuMs`, `statements`, `dbBytes` |
| `browser.profiles[desktop or mobile][page]` | `requests`, `bytes`, `byType`, `lcpMs`, `fcpMs`, `loadMs`, `cls`, `blockingMs`, `longTasks`, `scriptMs`, `layoutMs`, `styleMs`, `mainThreadMs`, `heapMb`, `domNodes`, `serverCpuMs`, `lcpElement`, `prefetch` and `api` (`requests`, `bytes`), `prefetched` (bytes per page), `repeat`, `idle` (`/` only); `firstVisit`: `serverCpuMs`, `scrolled`, `largest`; `failedRequests` |
| `browser.slow[page]` | `fcpMs`, `lcpMs`, `blockingMs`, `loadMs`, `requests`, `bytes` |
| `browser.clicks[click]` | `ms`, and `error` when the link was missing, loaded a document or showed no new heading |

Raise `schemaVersion` when a key changes meaning, so that `perf:compare` refuses to mix the two.
