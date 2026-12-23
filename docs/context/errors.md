# Error log

Format: signature, cause, fix, date. Policies and quirks that are not failures live in the topic docs.

## Top 10 save: column "top10_rank" is of type integer but expression is of type text
- Signature: `[API] Top10 PATCH error` with `Failed query: update "jokes" set "top10_rank" = CASE WHEN`; "Save Top 10" always answers 500.
- Cause: the values of a `CASE` made only of bound parameters are typed text.
- Fix: `THEN ${n}::int` in `src/app/api/jokes/top10/route.js`. Tests that mock the database cannot show this; `e2e/jokes.spec.js` saves and reads back against PostgreSQL.
- Status: fixed.
- Date: 2026-12-22

## Top 10 save: duplicate key value violates unique constraint "jokes_top10_rank_unique"
- Signature: `[API] Top10 PATCH error` with that message; 500 when two saves overlap.
- Cause: a save does not see the ranks an uncommitted save has just set, so it does not clear them.
- Fix: `pg_advisory_xact_lock` as the first statement of the transaction in `src/app/api/jokes/top10/route.js`; `e2e/jokes.spec.js` sends parallel saves.
- Status: fixed.
- Date: 2026-12-22

## page.load.test.jsx: expected [] to deeply equal [ 'Setup 7' ]
- Signature: "keeps the saved ranking when a search overtakes the first load" fails with that message on a loaded machine.
- Cause: more than 300 ms pass, the search debounce fires and the highlight splits the setup into two nodes, which a plain text query does not match.
- Fix: the test reads each element's whole text.
- Status: fixed.
- Date: 2026-12-22

## page.waitForLoadState: Test timeout of 30000ms exceeded (networkidle after a click)
- Signature: a browser test waits for `networkidle` after a click to another page and times out.
- Cause: on a server without a CDN pages carry `stale-while-revalidate`; when Chromium answers a repeated prefetch from its cache it renews the entry with a request of type Other, which gets its 200 but never a `loadingFinished` event, so Playwright counts it as open for ever.
- Fix: wait for the response or element the test needs; use `networkidle` only directly after `page.goto`.
- Status: fixed in the specs.
- Date: 2026-12-22

## Home page shows no posts after clicking a Home link
- Signature: the prefetch answers `x-nextjs-cache: STALE` with `s-maxage=1` every time.
- Cause: the build had no database, and Next does not renew a stale entry for a prefetch request (`server/response-cache`: `!isStale || context.isPrefetch` returns).
- Fix: the Docker image sets `WARM_HOME_PAGE=1` (`src/instrumentation.js`); `next start` without it is unchanged. See "Caching" in `app-architecture.md`.
- Status: fixed for the Docker image.
- Date: 2026-12-22

## e2e/home.spec.js: section[aria-labelledby="latest-heading"] a[href^="/blogs/"] not found
- Signature: that locator is not found, now and then, on a freshly started test server.
- Cause: a visit that finds an old copy starts its renewal and gets the old copy. Until that render ends, Next.js answers every other visit of the page with the same result (`lib/batcher.js`, `server/response-cache`), also when a write purged the page meanwhile.
- Fix: the spec waits until `/` holds posts before its tests. The same holds on a self-hosted server in production: for as long as one renewal runs, a visit after a write can still get the old page.
- Status: fixed in the spec; the server behaviour stays.
- Date: 2026-12-22

## e2e/caching.spec.js: an edit does not show on the next request of every list
- Signature: the test that expects a post and an edit on the very next request of every list fails now and then in the full suite.
- Cause: as for `e2e/home.spec.js` above: a render of the page that another worker started was in flight during the write, and the next request got its result.
- Fix: the test runs on a server of its own; the shared server cannot answer this deterministically.
- Tried and failed: waiting in the setup until the created post is listed (fixes the create, leaves the edit racing).
- Status: fixed in the spec; the server behaviour stays (see "Caching" in `app-architecture.md`).
- Date: 2026-12-22

## Browser tests run again on the same database: admin login answers 429, posts are missing from `/` or the feed
- Signature: `npm run test:browser` passes on a freshly seeded database and fails when run again without seeding. Seen on back-to-back runs: the specs that log in as admin get 429; the `beforeAll` of `e2e/caching.spec.js` times out waiting for its new post on `/`; on a later run "the complete lists run from the newest post to the oldest" does not find the seeded posts in `/feed.xml` (`Received: -1`).
- Cause: a run leaves what it wrote. The posts it created stay, and they are newer than the seeded ones: the home page shows only the newest few and the feed 25. The admin login attempts stay counted in `rate_limit_buckets`, five per shared bucket.
- Fix: migrate and seed before every run (steps under "Browser tests" in `dev-scripts.md`). The seed removes the posts the specs scheduled and empties `rate_limit_buckets`. CI gets a new Postgres service for each job.
- Status: expected behaviour; no code change.
- Date: 2026-12-22

## Lighthouse CI: No files were found with the provided path: .lighthouseci/
- Signature: the "Upload Lighthouse results" step of `.github/workflows/lighthouse.yml` logs `No files were found with the provided path: .lighthouseci/. No artifacts will be uploaded.` while the run succeeds and the run has no artifact.
- Cause: `lhci autorun` does write `.lighthouseci/` (its healthcheck reports the directory writable), but `actions/upload-artifact` skips hidden files and any file inside a directory whose name starts with `.` unless `include-hidden-files: true` is set (default `false`), so nothing matched. It is not caused by an upload-artifact version bump; the older version had the same result.
- Fix: the upload step sets `include-hidden-files: true` and runs only when `github.event_name == 'push'` and the guard step before it reports `safe=true`. Lighthouse reports embed `configSettings.extraHeaders`, and pull request runs send the deployment-protection bypass header, so a pull request run's results must not be published. The guard step also checks that `.lighthouseci/` exists and that no file in it contains `x-vercel-protection-bypass`, so a push run that somehow carried the header publishes nothing. Pull request runs produce no artifact by design. A run that sends the bypass header also keeps its reports off public storage: the step that adds the header to the temporary lhci config sets, in the same `jq` expression, `ci.upload` to the `filesystem` target with an output directory under the runner temp directory (outside the workspace), so `lhci autorun` writes the reports there instead of posting them to `temporary-public-storage`. With the `filesystem` target lhci does not run its GitHub status check, so such runs post no Lighthouse status. Runs without the header keep the checked-in upload settings.
- Tried and failed: nothing.
- Status: fixed in the workflow; confirm on the first push run to `main` after merge (artifact `lighthouse-results` should be present) and on a pull request run (the upload step is skipped, so no artifact).
- Date: 2026-12-08

## npm ci: Missing: esbuild@0.28.2 from lock file
- Signature: `npm ci` stops with `code EUSAGE`, "`package.json` and `package-lock.json` ... are in sync", then `Missing: esbuild@0.28.2 from lock file` (followed by `Missing: @esbuild/<platform>@0.28.2` lines), in CI on a Dependabot npm PR or after a local `npm install`.
- Cause: `package-lock.json` was written by npm 11, which drops the top-level `node_modules/esbuild` and `node_modules/@esbuild/*` 0.28.2 entries while other packages such as `drizzle-kit` and `tsx` retain their own older nested esbuild copies; none are the removed 0.28.2 top-level entries. CI runs Node 22, which ships npm 10, and npm 10 needs the top-level entries. npm 11 accepts the rewritten form, so the break only shows in CI. Reproduced 2026-12-08 with the lockfile of a Dependabot PR: npm 11.12.1 `npm ci --ignore-scripts` passed, npm 10.9.11 failed with the message above.
- Confirm: on an unchanged tree, `npm install --package-lock-only` with npm 11 rewrites the lockfile by removing the top-level `node_modules/esbuild` and `node_modules/@esbuild/*` 0.28.2 entries while other packages such as `drizzle-kit` and `tsx` retain their own older nested esbuild copies; none are the removed 0.28.2 top-level entries (about 512 lines removed on main at the time); `npx -y npm@10 install --package-lock-only` leaves it unchanged.
- Fix: regenerate the lockfile with npm 10 (`npx -y npm@10 install`), then prove it with a clean `npm ci` on npm 10 (and on npm 11, which also accepts it). Done for the dependency update branch of 2026-12-08 with npm 10.9.11.
- Tried and failed: nothing. A Dependabot recreate or rebase is not expected to help, because it builds the lockfile the same way (not tested).
- Status: fixed for that lockfile. The mismatch between local or Dependabot npm 11 and CI's npm 10 remains until CI's Node version changes.
- Update 2026-12-08: `engines.node`, the CI and Lighthouse workflows and the Docker images moved to Node 26 (npm 11). With npm 10 gone from CI the cause above no longer applies to CI. Expected status once that change is merged: no longer reproducible in CI; keep a lockfile that `npm ci` accepts on npm 11 (generate it with npm 11). Confirmed: `npm ci` in CI on Node 26 (npm 11) accepts the current lockfile.
- Date: 2026-12-08

## rate_limit.table_missing
- Cause: the migration that creates `rate_limit_buckets` has not been applied to the target database. Routes using the default limiter options fail open (no throttling) and log this once per process; admin login fails closed (503). See "Rate limiting" in `app-architecture.md`.
- Fix: run `npm run db:migrate` (see `db-migrations.md`). Source: `README.md` "Deployment Notes".
- Date: 2026-11-15

## rate_limit.proxy_unconfigured
- Cause: `NODE_ENV=production` with no trusted client-IP source configured, so the limiter throws and rate-limited POSTs return 503 "Unable to establish trusted client identity". Mechanism and settings: "Rate limiting" in `app-architecture.md`.
- Fix: configure a source as described there; see `README.md` "Deployment Notes" for deployment-specific guidance.
- Date: 2026-11-15

## next/font/google: Can't resolve '@vercel/turbopack-next/internal/font/google/font'
- Signature: `Can't resolve '@vercel/turbopack-next/internal/font/google/font'`, with `next/font/google queries have exactly one entry` underneath, during `next build`.
- Cause: about one in eight times Google Fonts answers the build's CSS request with font-file URLs that contain `&` (`https://fonts.gstatic.com/l/font?kit=...&skey=...&v=...`) instead of `.../s/<font>/vNN/....woff2`. Turbopack in Next 16.4.2 packs each URL into a query string and fails on the `&`. Any of the three fonts can trigger it. A checkout that drew the bad answer keeps failing because the answer is cached in `.next`.
- Fix: Next 16.5.1, and the fonts are self-hosted with `next/font/local` (`src/app/fonts/`), so the build makes no request to Google.
- Tried and failed: nothing. Re-running the build only helps by chance; a checkout that keeps failing needs its `.next` directory removed.
- Date: 2026-12-08

## Minified React error #418 (args HTML) on the live home page
- Signature: `Minified React error #418; visit https://react.dev/errors/418?args[]=HTML`, logged on `/` only (Lighthouse mobile run, 2026-12-07, Next 16.4.2; also on the Vercel preview of this branch on Next 16.5.1).
- Cause: `src/app/page.js` had `revalidate = 300` (now 86400). On Vercel, when the page was regenerated after that window it is rendered for the path `/index` instead of `/`, so `usePathname()` returns `/index` in the server HTML. The mismatch came from `NavLinks` (no `aria-current`, no active pill `<span>`) and `FloatingContactButton` (collapsed contact label), whose first render on `/` in the browser had different markup. `MobileNav` also reads the path but renders nothing path-dependent until it is opened; it uses the helper so the three stay consistent.
- See it on a preview: load `/` once, wait about 20 seconds, load again. `curl -s --compressed <url>/ | grep -o '\"c\":\[[^]]*\]'` shows `"c":["","index"]` instead of `"c":["",""]`, and `grep -o aria-current | wc -l` shows 0 instead of 1. `e2e/home.spec.js` run against that URL fails on #418 (scratch Playwright config with `baseURL` set and no web server).
- Fix: `normalizePathname` (`src/lib/routePath.js`) maps `/index` to `/` and leaves every other value alone; the three components read the path through it. `src/components/Header/pathHydration.test.jsx` server-renders on `/index`, hydrates on `/` and asserts no hydration error.
- Tried and failed: a fresh local build never shows it, because a build-time prerender is for `/`; only the regenerated page is rendered for `/index`. So production and dev builds of this branch and of main, phone viewport, other time zones and locales, dark scheme, reduced motion, CPU throttling and a local Lighthouse run all passed. Date formatting was also ruled out (post dates are rendered by a server component).
- Harness trap: `next dev` listening on all addresses blocks `/_next` resources for a page opened on a 127.0.0.1 origin, so nothing hydrates and a hydration check passes on a page that never ran client code. The browser tests run the production build (`scripts/e2e-server.mjs`), so the trap applies only when `PLAYWRIGHT_BASE_URL` points at a `next dev` server. The spec asserts the footer clock and no failed `/_next/static/` request before it checks the console.
- Status: fixed. Observed on the production deployment and on Vercel previews (marker `"c":["","index"]` in the page HTML after the first regeneration). Fix confirmed on the Vercel preview of the fix in the regenerated state. To be confirmed on production after merge: load the home page, wait six minutes, reload with the console open.
- Date: 2026-12-08

## e2e/hero.spec.js: the scene replaces the CSS orb without a layout shift: Test timeout of 30000ms exceeded
- Signature: in the `browser-smoke` job, `the scene replaces the CSS orb without a layout shift: light` and `: dark` fail with `Test timeout of 30000ms exceeded.`, at a different line each time (`page.evaluate`, `context.close`).
- Cause: these two tests drew every frame for real, about 190 of them at 896x880 in software WebGL, though only one is read. The fake clock queues frames faster than a processor draws them, and a later call waits for the queue. On two processors with two workers single steps took up to 28 s and a test 30 to 44 s; on an idle many-core machine about 4 s.
- Fix: the draw calls do nothing until `readLayers` turns them on for the one frame it reads (`window.__draw`). Same pixel shares, 1.5 to 3.3 s on two processors. To reproduce a slow runner, run the specs under `taskset -c 0,1`.
- Tried and failed: nothing.
- Status: fixed in the spec.
- Date: 2026-12-23

## After deploy, job `warm`: second answer was not served from the cache (x-vercel-cache: MISS)
- Signature: the `warm` job of `.github/workflows/after-deploy.yml` fails with `<path>: second answer was not served from the cache (x-vercel-cache: MISS)` for pages rendered on demand (post pages, category pages, the joke deck); in the first production run, 33 of 46 URLs.
- Cause: the script expected a cached answer on the request sent immediately after the one that rendered the page. The pages were cached: about seven minutes after the run, `/categories/all`, a post page and the joke deck answered `HIT`, and the `date` of the stored category page was the time of the run's own requests. Vercel does not promise a `HIT` on the very next request: its CDN cache page, about the `Cache-Control` of function responses (not about ISR), says "On a cold cache, expect `MISS`, then `HIT` within 60 seconds."
- Fix: `warm` still requests every URL twice. Those whose valid second answer is not cached are asked again after shared pauses of 5, 10, 15 and 30 s, and a page still uncached then fails: `not served from the cache after 6 requests and 60 s of waiting`. See `perf-gates.md`.
- Unproven: how long this site's pages take to be stored (not measured), so whether 60 s is enough; the miss cannot be reproduced on a warm site. The next production deployment is the first real test.
- Tried and failed: waiting per URL, six requests 2 s apart (8 s). Never deployed; rejected in review as far inside the documented 60 s, and a 60 s wait per URL cannot fit the job's 15 minutes.
- Status: fixed in the script; to be confirmed on the next production deployment.
- Date: 2026-12-23
