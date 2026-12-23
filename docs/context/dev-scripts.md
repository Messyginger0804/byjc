# Dev commands, scripts and environment variables

All commands run from the repo root. Dependencies come from `npm ci` (`package-lock.json`).

## Fonts
Fonts are self-hosted (`next/font/local`, woff2 files and OFL texts in `src/app/fonts/`), so the build needs no network.

## Local setup
`npm run dev:docker` (`scripts/dev-docker.sh`) runs `docker compose up --build app`: it starts the `db` service, then the `app` container, which generates `ADMIN_JWT_SECRET` and `BLOG_API_SECRET` (and an admin password, printed once) when unset, runs `npm run db:migrate`, and starts `npm run dev`. The app is on `APP_PORT` (default 3002).

## npm scripts (`package.json`)
- `dev`: `next dev`. `build`: `next build` (no `postbuild`; the sitemap and robots are App Router routes, `src/app/sitemap.xml/[[...index]]/route.js` and `src/app/robots.js`). `start`: `next start`.
- `dev:docker`: `scripts/dev-docker.sh`, runs the full stack (db + app) with `docker compose`, resetting the app's `node_modules` volume. `dev:docker:3002`: `scripts/dev-docker-port.sh`. `dev:local`: starts compose `db`, migrates, runs `next dev -p 3002` on the host.
- `lint`: `eslint src`. `test`: `vitest` (watch). `test:run`: `vitest run`. `test:coverage`: counts every `.js`/`.jsx` file under `src/` and `db/` (minus the exclusions in `vitest.config.mjs`: page and layout files, svgs), not only files a test imports. The thresholds in `vitest.config.mjs` sit two whole points below the figures measured with that include, so that differences between Node versions do not fail a run; raise them as tests are added and never lower them to get a pass. Vitest also maps `@/db/*` to `db/*`, as `jsconfig.json` does. `test:browser`: Playwright (`playwright.config.mjs`, `e2e/`; see "Browser tests"). Lighthouse has no root script: `npm ci --prefix tools/lighthouse`, then `tools/lighthouse/node_modules/.bin/lhci autorun` (`.lighthouserc.json`, see `perf-gates.md`).
- Lockfile: CI and the Docker images run Node 26 with npm 11 (the Vercel build's npm version is not recorded here). `package-lock.json` is now in the form npm 11 wrote (npm 11.12.1), and `npm ci` on npm 11 accepts it. That rewrite dropped the top-level `esbuild@0.28.2` and `@esbuild/*` entries; before CI moved to Node 26, a lockfile in npm 11 form failed `npm ci` on npm 10 with `Missing: esbuild@0.28.2 from lock file` (see `errors.md`). CI uses the newest Node 26 the runner offers while the Docker images pin an exact 26.x release, so the minor versions can differ. A local Node other than 26 prints an `EBADENGINE` warning for `engines.node` (`engine-strict` is off, so installs still work); the npm version does not trigger it.
- Overrides: `postcss-selector-parser` is pinned to `6.1.6` in `package.json` `overrides` because `@tailwindcss/typography` (post route only) pins `6.0.10`; the other dependencies resolve their patched versions from range.
- `prepare`: `husky`. Hooks in `.husky/`: pre-commit `lint-staged` (`eslint --fix` on `*.{js,jsx}`), pre-push lint + `test:run` + build.
- Database: `db:generate`, `db:migrate`, `db:migrate:prod`, `db:studio` (see `db-migrations.md`).
- Content, each with a `:prod` variant that loads `scripts/with-prod-env.js` (maps `BLOG_API_BASE_URL_PROD` or `NEXT_PUBLIC_PROD_URL` to `BLOG_API_BASE_URL`, and `BLOG_API_SECRET_PROD` to `BLOG_API_SECRET`): `blog:create` (`create-blog.js`, takes a file path), `blog:update` (`update-blog.js`), `blog:feature` (`feature-blog.js`, `--slug` and `--slot`). These call the blog HTTP API with the shared secret.
- Jokes: `joke:add` / `joke:add:prod` (`add-joke.js`, setup and punchline args), `jokes:add-bulk` / `jokes:add-bulk:prod` (`add-jokes-bulk.js`, `--file`, `--dry-run`; documented in `README.md`), `db:seed-jokes` (`seed-jokes.js`). The `:prod` jokes variants load `scripts/with-prod-jokes.js`.

## Browser tests
`npm run test:browser` runs Playwright against the **production build**: `playwright.config.mjs` starts `node scripts/e2e-server.mjs`, which builds with no database (`DATABASE_URL` on a closed port), copies `.next/standalone`, `public/` and `.next/static` together as the Dockerfile does, and starts that server on `127.0.0.1:PLAYWRIGHT_PORT` (default 4173) with `reuseExistingServer: false`. `PLAYWRIGHT_BASE_URL` targets a running server instead (it may be `next dev`): specs that write through the API, need the test login value or depend on production mode are skipped there, and `home.spec.js` needs that server to show at least one post on `/`. The server needs a migrated and seeded database. Locally:
1. `POSTGRES_URL= DATABASE_URL=postgresql://byjc:byjc_dev@127.0.0.1:5432/byjc npm run db:migrate`
2. `POSTGRES_URL= DATABASE_URL=<same url> node e2e/fixtures/seed.mjs` (idempotent; refuses a non-local host and refuses to run when `POSTGRES_URL` is set).
3. `PLAYWRIGHT_PORT=<port> POSTGRES_URL= DATABASE_URL=<same url> npm run test:browser`.
To build and test in two steps: `node scripts/e2e-server.mjs --build` (same `PLAYWRIGHT_PORT`), then `E2E_SKIP_BUILD=1 npm run test:browser`. The serve step refuses a port that anything holds on `127.0.0.1` or `::1` (the tests visit `localhost`), and a `.next` that the build step did not make for that port. Either build replaces `.next`.

The tests visit `http://localhost:<port>`, which is also the build's `NEXT_PUBLIC_PROD_URL`, so header links are same-origin and navigate in the client. The server gets test-only `ADMIN_JWT_SECRET` and `BLOG_API_SECRET` (random per run; the specs see them as `E2E_ADMIN_JWT_SECRET` and `E2E_BLOG_API_SECRET`), an `ADMIN_PASSWORD` hash computed from `ADMIN_LOGIN_VALUE`, an empty `POSTGRES_URL` and `TRUSTED_PROXY_PLATFORM=none` (without it login and comments answer 503 in production). It refuses a non-local database.

Because the build has no database, `/` is prerendered without posts and is stored that way for one second; a later request for the document renews it, and so does a write through the blog API. `home.spec.js` schedules a post an hour ahead to purge it and waits until `/` holds posts.

Fixtures: `e2e/fixtures/data.mjs` holds the slugs, titles, login value and content the specs use (published posts, one with links, code and emphasis in its headings and an `env` fence, one with 35 comments; one draft; 60 jokes with a top-10 entry). `e2e/fixtures/schedule.mjs` creates a scheduled post through `POST /api/blogs`. The seed also removes scheduled posts left by earlier runs and empties `rate_limit_buckets`. The CI `browser-smoke` job runs the same migrate, seed and test steps against a Postgres service.

Specs:
- `smoke.spec.js`: liveness; a missing post answers 404; the seeded fixtures; a scheduled post is not public early.
- `home.spec.js`: post cards show and no hydration error on `/`.
- `home-warm.spec.js`: the home warm-up (`WARM_HOME_PAGE=1`) and, with `VERCEL` set, which paths below a post pass the proxy.
- `caching.spec.js`: stored lists, feed and sitemap, renewal after writes, scheduled posts, other methods, page sizes. The next-request claim and the bound by the second purge each start a server of their own, because other specs load the lists all the time. The next-request test lets the create's second purge pass before it makes the edit, so that this purge cannot stand in for the edit's first one. The bound test holds the database's answers to each list's read back through a relay, so every list stores its old copy after the purge and needs the second one. Its setup also requires each old copy to stay fresh past the deadline; where a post that another spec scheduled cuts the window short, it waits for that moment and takes new copies (45 seconds at most). A fixture ends these servers and the relay, also after a test timeout.
- `deep-paths.spec.js`: no form of a path below a post is stored.
- `post.spec.js`: a published and an unpublished post, one-document views, contents links, the `env` block, windows, a scheduled post, page size.
- `comments.spec.js`: posting, leaving and coming back, a thread over 30, time zones, renewal through `PATCH`, deletion by the admin. It posts three of the five comments a minute that the limit allows.
- `post-delete.spec.js`: `DELETE /api/blogs/<slug>` is refused with 405.
- `edge.spec.js`: the built proxy matcher, the admin gate and subdomains by `Host` header, resume, image headers and widths, stored routes, admin client navigation.
- `jokes.spec.js`: the deck and random routes, the jokes page, purges, the top 10.
- `hero.spec.js`: the hero orb (`hero-scene.md`). `shell.spec.js`: entrances, theme, links, menu, dialog, scroll styles (`client-runtime.md`). `markup.spec.js`: icons and imported images (`content-markup.md`).
- `admin-login.spec.js`: a wrong password gives "Invalid password"; the right one opens the admin pages with a `Secure` cookie, which Chromium keeps on `http://localhost`.

Admin login allows five attempts per client address, refilling one per 30 seconds, and without a proxy every client shares that bucket, so keep the number of attempts in the specs small. Other specs sign their own session with `e2e/fixtures/admin.mjs`, which uses the key `playwright.config.mjs` makes for each run and refuses when `PLAYWRIGHT_BASE_URL` is set.

`net::ERR_NETWORK_CHANGED` in a browser test means that a container started or stopped on the machine during the run.

## Performance harness
`scripts/perf/` measures the production build (sizes, build time, server CPU and memory, latency, SQL per request, browser page weight). `scripts/perf/README.md` has the setup, flags, method, result schema and which numbers transfer to Vercel.
- `npm run perf:seed`: loads a fixed dataset shaped like production (18 posts, 300 jokes). It stops if the database holds rows it did not create; `-- --reset` deletes every blog, comment, joke and rate-limit row first, so use a dedicated database.
- `npm run perf:run -- --label <name>`: seeds, deletes `.next`, builds, starts the standalone server on 127.0.0.1:3410 and writes one JSON file to the OS temp directory (`--out` to choose; paths inside the repo are refused). `--skip-build` and `--skip-browser` shorten it.
- `npm run perf:compare -- before.json after.json`: prints Markdown tables with the ratios; with one file it prints absolute numbers. Both files need the same schema version.

The browser part visits `http://localhost:<port>` and requires `NEXT_PUBLIC_PROD_URL` to be that origin, so the header links are prefetched as on the live site.

Local database only: run all of them with `POSTGRES_URL= DATABASE_URL=postgresql://...@127.0.0.1:<port>/<db>`. They refuse a non-loopback host, a `?host=` override and a non-empty `POSTGRES_URL` (from the shell or `.env.local`), so a checkout whose `.env.local` holds production credentials cannot run them against production.

Trap: the standalone server saves rendered pages in `.next/server/route-cache` as well as `.next/cache`. A restart alone does not make it cold, so the harness restores all of `.next` except `static/` before each start.

## Budgets
`node scripts/budgets/run.mjs` (after `npm run build`) checks the build and the repository against `scripts/budgets/limits/*.json`: first-load and lazy JavaScript, render modes and windows, prerendered HTML, CSS, fonts, asset files, public files traced into the server, forbidden imports and more. `scripts/budgets/README.md` has the file format; `--report` prints the measured values. `limits/w1.json` holds the unoptimized build's values plus 3%.

## How scripts get env
Scripts are run with `node --env-file=.env.local`, so values come from a local `.env.local` (gitignored via `.env*.local`). `:prod` variants add `--import=./scripts/with-prod-*.js` to remap to production values. Never print or commit env values.

## Other files under `scripts/`
`run-migration.js`, `verify-legacy-migration.mjs` (needs an empty throwaway database), `migrate-json-to-pg.cjs` (loads `blog.json`), `verify-rls.mjs` (see `db-migrations.md`), `e2e-server.mjs` ("Browser tests"), `after-deploy.mjs`, `lighthouse-target.mjs` and `vercel-ignore.sh` (see `perf-gates.md` and `edge-and-deploy.md`). `add-jokes-bulk.test.js` and `migrate-json-to-pg.test.js` run under Vitest.

## Environment variable names read by the code
- Database (how they are used: "Connection setup" in `db-migrations.md`): `POSTGRES_URL`, `DATABASE_URL`, `PROD_DATABASE_URL`, `DATABASE_SSL_MODE`, `DATABASE_CA_CERT`, `DATABASE_CA_CERT_PATH`, `PGSSLROOTCERT`.
- Auth: `ADMIN_JWT_SECRET`, `ADMIN_PASSWORD` (a bcrypt hash), `BLOG_API_SECRET`, `BLOG_API_SECRET_PROD`.
- Rate limiting: `TRUSTED_PROXY_PLATFORM` (`cloudflare` or `none`) and `VERCEL`; see "Rate limiting" in `app-architecture.md`. `VERCEL_ENV` is also read; `scripts/vercel-ignore.sh` reads `VERCEL_GIT_PREVIOUS_SHA` and `FORCE_BUILD`.
- `WARM_HOME_PAGE=1` (set by the Dockerfile): the server requests `/` after it starts; see "Caching" in `app-architecture.md`.
- Site and scripts: `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_PROD_URL`, `BLOG_API_BASE_URL`, `BLOG_API_BASE_URL_PROD`, `BLOG_POST_PATH`, `JOKES_API_BASE_URL`, `JOKES_FILE`, `JOKES_BULK_DELAY_MS`, `NEXT_PUBLIC_EMAILJS_PUBLIC_KEY`, `NEXT_PUBLIC_EMAILJS_SERVICE_ID`, `NEXT_PUBLIC_EMAILJS_TEMPLATE_ID`.
- Server contact email: `RESEND_API_KEY`, `CONTACT_EMAIL_FROM`, `CONTACT_EMAIL_TO` (server-side only). For same-origin JSON, missing configuration or a blocked deployment returns 503 before rate limiting or provider access. On Vercel (`VERCEL` nonempty and not `0`), only `VERCEL_ENV=production` allows sending; missing or other values block. Self-hosted (`VERCEL` unset, empty, or `0`) can send when configured. `VERCEL_ENV=preview` always blocks, including on self-hosted deployments. On a self-hosted production build the contact rate limit also needs `TRUSTED_PROXY_PLATFORM` (`cloudflare` or `none`); without either valid same-origin requests return 503 before body validation, and `none` shares one bucket across all visitors (see "Rate limiting" in `app-architecture.md`). These are distinct from the existing client-side EmailJS variables above.
- Compose only: `DB_PORT`, `APP_PORT`.
- Tooling: `ANALYZE` (bundle analyzer), `PLAYWRIGHT_BASE_URL`, `PLAYWRIGHT_PORT`, `E2E_SKIP_BUILD`, `E2E_BLOG_API_SECRET`, `E2E_ADMIN_JWT_SECRET`, `NODE_ENV`, `NEXT_PHASE`.

In docker compose, `ADMIN_JWT_SECRET`, `BLOG_API_SECRET` and `ADMIN_PASSWORD` are generated at container start when unset (the password is printed once, only its hash is exported). Compose deliberately has no `env_file` and does not mount the repo root, so `.env.local` is not loaded into the container.
