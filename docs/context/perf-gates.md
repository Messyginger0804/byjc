# Checks that keep the site fast

## After-deploy check

`.github/workflows/after-deploy.yml`, job `warm`, runs `node scripts/after-deploy.mjs warm` after a successful
Production deployment, or by hand (Actions, "After deploy", task `warm`). A deployment empties the page cache;
this fills it and fails when a page is not cached.

It requests `/sitemap.xml`, `/feed.xml`, `/categories/all`, every URL in the sitemap, every category linked from
`/categories/all` and the table's `extraPaths`, each twice, one at a time. A URL whose second answer is valid but not
from the cache is put aside. When all URLs have had their two requests, the ones put aside are asked once more after
each of four shared pauses (5, 10, 15 and 30 s, 60 s in all) until each answers from the cache. A fully cached site
costs two requests per URL and no pause. A page rendered on demand can still miss on the second request (see
`errors.md`). It only sends GET requests to
`https://www.byjc.dev` (the host is a constant; the apex redirects there), with the user agent `site-check/1.0`,
no secrets and no npm packages. It fails when:

- an answer is not a 200, or a request takes more than 30 s;
- a URL is still not served from the cache (`x-vercel-cache` `HIT`, `STALE` or `PRERENDER`) after all four pauses;
- the second or any later answer's `Cache-Control` differs from the table, or says `private` or `no-store` (such a
  URL fails at once, as does a later answer that is not a 200 or a request that fails);
- a redirect chain is longer than the row lists (none by default), or leaves the origin;
- the sitemap lists another origin or no post, `/categories/all` links to no category, or a URL has no row.

Each failure is printed as soon as it is found, so a run stopped by the job's time limit still says what failed. A
URL that stays uncached is only reported after the last pause.

The 60 s comes from Vercel's CDN cache page, which says "On a cold cache, expect `MISS`, then `HIT` within 60
seconds." That page is about the `Cache-Control` of function responses, not about ISR, and how long this site's pages
take to be stored has not been measured.

Worst case, all 46 URLs listed on 2026-12-23 uncached to the end: 276 requests and 60 s of pauses, which is 336 s at
1 s per request and 612 s at 2 s, inside the job's 15 minutes. At 2 s per request the limit is reached at about 70
URLs. Requests that hang for their 30 s can exceed it.

Cache windows are not checked: Vercel keeps `s-maxage` to itself, so a client cannot see a wrong window. Because
`STALE` passes, a page whose renewal keeps failing is not noticed either.

### The table (`scripts/after-deploy-table.json`)

Each row has a `pattern` (regular expression on the path, first match wins), the `cacheControl` a client receives,
`provisional`, a `note` and optionally `redirects` (allowed steps). A row is provisional until that header has been
read from the deployed code. When a route starts or stops being cached, change its row, then set `provisional` to
`false` after a run against production. `extraPaths` holds the joke deck. Rows for the images and the
resume take effect only when a path of theirs is added there.

The check expects the list pages, the feed and the sitemap to be cached. **Until that change is deployed, a
production run fails on them**: deploy this workflow with it or after it.

## Daily database query

Job `keepalive`, daily at 09:23 UTC and by hand (task `keepalive`): one `GET /api/comments/site-keepalive`. The route
is not cached and runs its query for any slug, so no real slug is needed. It fails unless the answer is a 200 with a
JSON array that did not come from the cache; redirects count as failure.

It is there because a Supabase Free project can be paused after a week of very low activity, and cached pages send
almost no queries. Not confirmed: the project's plan, and that one query a day counts as enough activity.

- A failed scheduled run is reported by GitHub's notification to whoever last changed the schedule (subject to that
  account's notification settings).
- GitHub disables scheduled workflows in a public repository after 60 days without repository activity. Re-enable it
  in the Actions tab.
- To remove it (for example on a paid plan): delete the `keepalive` job, the `schedule` trigger and the `keepalive`
  option of `workflow_dispatch` (make `warm` the default), then `keepalive` in `scripts/after-deploy.mjs` and the
  tests for both.

## CI

`.github/workflows/ci.yml` has two jobs; audit, lint, tests with coverage, build, budgets, migrations, legacy
replay and browser tests each fail the run.

The check named `migrations` no longer exists. If a branch protection rule or ruleset requires it, pull requests wait
for it forever: remove it from the required checks before merging the change. The repository settings have not been
checked.

- `test`: `npm ci`, audit, lint, coverage, build, then `node scripts/budgets/run.mjs` on that build. It checks every
  file in `scripts/budgets/limits/`, so a new limits file needs no workflow change (`scripts/budgets/README.md`).
  The build has no database: the budget for `/` covers the document without post cards, and their growth is not seen.
  The limit files with a `forbiddenImports` list (`w7.json`, `w8.json`, `w9.json`, `w10.json`) refuse imports under
  `src/` only, so a removed package that is added back to `package.json` but not imported there is not caught.
- `browser-smoke`: one Postgres 17 service and one install for migrations, legacy replay (its own database,
  `legacy_replay`), seed and Playwright. The browser tests build the app and run it on the production server
  (`scripts/e2e-server.mjs`). Before anything uses the database, the job sets `shared_preload_libraries` to
  `pg_stat_statements` and restarts the service container. A service container takes no command, hence the restart.
  The step fails if the module is not loaded afterwards. It is there for specs that count SQL statements through
  `openDatabaseStats` (`scripts/perf/lib/db.mjs`): without the module such a spec skips the count, notes that in its
  report and still passes. If no spec under `e2e/` calls it, the step has no use and can be removed.
- Only pull request runs are cancelled by a newer push. A push to `main` gets a concurrency group per commit, so it
  is neither cancelled nor dropped while waiting.
- Caches: `.next/cache/turbopack` (one per job and lockfile) and `~/.cache/ms-playwright` (one per Playwright
  version). A cache entry is never rewritten under the same key, so the Next cache is as old as the last lockfile
  change. Whether it shortens the CI build has not been measured.

`scripts/workflows.test.js` reads the workflow files and asserts these properties, and those of "After deploy" and
"Lighthouse". It runs with the unit tests. It does not run the workflows: only GitHub does that.

## Lighthouse

`.github/workflows/lighthouse.yml`. A pull request audits `/`, `/blogs` and `/portfolio` of its Vercel preview.

A push to `main` audits `https://www.byjc.dev`: those three pages and one post. `scripts/lighthouse-target.mjs`
(no dependencies) does two things first:

- `wait`: reads the commit's deployments with the job's token and waits at most 5 minutes for a successful
  `Production` one. It never fails the run. A deployment that was skipped (`scripts/vercel-ignore.sh`) or is late
  gives a notice, one that ended in an error gives a warning, and what is live is audited. A skipped deployment
  therefore costs the full 5 minutes.
- `post`: takes the first post in the live sitemap. It fails the run if there is none.

The post page is held to the same thresholds as the other pages; its scores had not been measured when it was added.

Lighthouse CI is installed from `tools/lighthouse/` (its own `package.json` and lockfile, updated by Dependabot) with
`npm ci --ignore-scripts`. The job holds the deployment-protection bypass secret, so it installs nothing else, calls
no `npx` and gives the secrets to the audit step only (the bypass secret on pull request runs only). Pull requests
from forks skip that step.

Dependabot's pull request runs get no Actions secrets (GitHub's documented behaviour; the repository settings have not
been checked). If the preview answers 401 or 403, the step only runs `lhci --version` and passes. A bump of
`tools/lighthouse/` is therefore not audited before it is merged: check the Lighthouse run of the push to `main`.

To run it on your machine: `npm ci --prefix tools/lighthouse`, then `tools/lighthouse/node_modules/.bin/lhci autorun`.

#### Production TBT diagnostics

Pushes to `main` enable Lighthouse's native `--collect.settings.saveAssets=true`; pull requests keep the
existing collection unchanged. After the normal publish-safety guard, the workflow selects only reports whose
`total-blocking-time.numericValue` is strictly greater than 600 ms. A selected report must have both requested and
final URLs on `https://www.byjc.dev`, no extra headers, a valid timestamp, and a unique matching Lighthouse trace
asset from that same run. Malformed TBT metrics, marker-bearing traces, missing/empty/symlinked traces and ambiguous prefixes are skipped with
an operational warning; untrusted reports (including unsafe URLs, headers or timestamps) and unavailable Lighthouse
naming helpers fail closed. Diagnostic selection never changes the audit result.

Selected traces are copied (never linked) into a private runner-temporary directory and renamed to the matching
`lhr-<digits>-<digits>.trace.json` report stem. Only that directory is uploaded as the separately named
`lighthouse-traces` artifact, retained for 7 days, and only when a push is safe and a spike was selected. Normal
results remain in `lighthouse-results`; preview runs and score-only results produce no trace artifact.

To download a trace from a run: open its `lighthouse-traces` artifact, save the `.trace.json` file, and load it in
Chrome DevTools Performance (`Ctrl+Shift+I` → **Performance** → **Load profile…**). The report stem and public
pathname printed by the workflow identify which page to inspect; no query strings or credentials are printed.

## Assumptions about GitHub and Vercel

Taken from their documented behaviour, not verified from this repository. Check them on the first real runs.

- Vercel creates GitHub deployments whose environment starts with `Production`, and reports
  `deployment_status.state == 'success'`. If the name differs, the `warm` job is skipped, not failed: look for a
  run after the next deployment.
- The `success` status is sent once the production domain serves the new deployment. If it came earlier, the run
  would warm the previous one.
- A `deployment_status` run uses the workflow and script of the deployed commit.
- A page is served from the cache within 60 s of the miss that rendered it (the delay has not been measured).
  Runners are in one region, so a `HIT` says nothing about other edge locations.
- Vercel does not challenge or rate limit requests from GitHub runners.
- `job.services.postgres.id` names a container that `docker restart` accepts, and the published port is the same
  after the restart.
