# Error log

Format: signature, cause, fix, date. Policies and quirks that are not failures live in the topic docs.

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
- Cause: `src/app/page.js` has `revalidate = 300`. On Vercel, when the page is regenerated after those 300 seconds it is rendered for the path `/index` instead of `/`, so `usePathname()` returns `/index` in the server HTML. The mismatch came from `NavLinks` (no `aria-current`, no active pill `<span>`) and `FloatingContactButton` (collapsed contact label), whose first render on `/` in the browser had different markup. `MobileNav` also reads the path but renders nothing path-dependent until it is opened; it uses the helper so the three stay consistent.
- See it on a preview: load `/` once, wait about 20 seconds, load again. `curl -s --compressed <url>/ | grep -o '\"c\":\[[^]]*\]'` shows `"c":["","index"]` instead of `"c":["",""]`, and `grep -o aria-current | wc -l` shows 0 instead of 1. `e2e/home.spec.js` run against that URL fails on #418 (scratch Playwright config with `baseURL` set and no web server).
- Fix: `normalizePathname` (`src/lib/routePath.js`) maps `/index` to `/` and leaves every other value alone; the three components read the path through it. `src/components/Header/pathHydration.test.jsx` server-renders on `/index`, hydrates on `/` and asserts no hydration error.
- Tried and failed: a fresh local build never shows it, because a build-time prerender is for `/`; only the regenerated page is rendered for `/index`. So production and dev builds of this branch and of main, phone viewport, other time zones and locales, dark scheme, reduced motion, CPU throttling and a local Lighthouse run all passed. Date formatting was also ruled out (post dates are rendered by a server component).
- Harness trap: `next dev` listening on all addresses blocks `/_next` resources for a page opened on a 127.0.0.1 origin, so nothing hydrates and a hydration check passes on a page that never ran client code. `playwright.config.mjs` starts the dev server with `-H 127.0.0.1`, and the spec asserts the footer clock and no failed `/_next/static/` request before it checks the console.
- Status: fixed. Observed on the production deployment and on Vercel previews (marker `"c":["","index"]` in the page HTML after the first regeneration). Fix confirmed on the Vercel preview of the fix in the regenerated state. To be confirmed on production after merge: load the home page, wait six minutes, reload with the console open.
- Date: 2026-12-08
