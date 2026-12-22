# Dev commands, scripts and environment variables

All commands run from the repo root. Dependencies come from `npm ci` (`package-lock.json`).

## Fonts
Fonts are self-hosted (`next/font/local`, woff2 files and OFL texts in `src/app/fonts/`), so the build needs no network.

## Local setup
`npm run dev:docker` (`scripts/dev-docker.sh`) runs `docker compose up --build app`: it starts the `db` service, then the `app` container, which generates `ADMIN_JWT_SECRET` and `BLOG_API_SECRET` (and an admin password, printed once) when unset, runs `npm run db:migrate`, and starts `npm run dev`. The app is on `APP_PORT` (default 3002).

## npm scripts (`package.json`)
- `dev`: `next dev`. `build`: `next build` (no `postbuild`; the sitemap and robots are App Router routes, `src/app/sitemap.js` and `src/app/robots.js`). `start`: `next start`.
- `dev:docker`: `scripts/dev-docker.sh`, runs the full stack (db + app) with `docker compose`, resetting the app's `node_modules` volume. `dev:docker:3002`: `scripts/dev-docker-port.sh`. `dev:local`: starts compose `db`, migrates, runs `next dev -p 3002` on the host.
- `lint`: `eslint src`. `test`: `vitest` (watch). `test:run`: `vitest run`. `test:coverage`: counts every `.js`/`.jsx` file under `src/` and `db/` (minus the exclusions in `vitest.config.mjs`: page and layout files, svgs), not only files a test imports. The thresholds are the figures measured with that include, rounded down (statements 63, lines 63, branches 67, functions 55); re-measure and set them to the new figure rounded down if the coverage step fails after other changes merge, and raise them as tests are added. Vitest also maps `@/db/*` to `db/*`, as `jsconfig.json` does. `test:browser`: Playwright (`playwright.config.mjs`, `e2e/`; see "Browser tests"). `lighthouse`: `lhci autorun` (`.lighthouserc.json`).
- Lockfile: CI and the Docker images run Node 26 with npm 11 (the Vercel build's npm version is not recorded here). `package-lock.json` is now in the form npm 11 wrote (npm 11.12.1), and `npm ci` on npm 11 accepts it. That rewrite dropped the top-level `esbuild@0.28.2` and `@esbuild/*` entries; before CI moved to Node 26, a lockfile in npm 11 form failed `npm ci` on npm 10 with `Missing: esbuild@0.28.2 from lock file` (see `errors.md`). CI uses the newest Node 26 the runner offers while the Docker images pin an exact 26.x release, so the minor versions can differ. A local Node other than 26 prints an `EBADENGINE` warning for `engines.node` (`engine-strict` is off, so installs still work); the npm version does not trigger it.
- Overrides: `postcss-selector-parser` is pinned to `6.1.6` in `package.json` `overrides` because `@tailwindcss/typography` pins `6.0.10`; the other dependencies resolve their patched versions from range.
- `prepare`: `husky`. Hooks in `.husky/`: pre-commit `lint-staged` (`eslint --fix` on `*.{js,jsx}`), pre-push lint + `test:run` + build.
- Database: `db:generate`, `db:migrate`, `db:migrate:prod`, `db:studio` (see `db-migrations.md`).
- Content, each with a `:prod` variant that loads `scripts/with-prod-env.js` (maps `BLOG_API_BASE_URL_PROD` or `NEXT_PUBLIC_PROD_URL` to `BLOG_API_BASE_URL`, and `BLOG_API_SECRET_PROD` to `BLOG_API_SECRET`): `blog:create` (`create-blog.js`, takes a file path), `blog:update` (`update-blog.js`), `blog:feature` (`feature-blog.js`, `--slug` and `--slot`). These call the blog HTTP API with the shared secret.
- Jokes: `joke:add` / `joke:add:prod` (`add-joke.js`, setup and punchline args), `jokes:add-bulk` / `jokes:add-bulk:prod` (`add-jokes-bulk.js`, `--file`, `--dry-run`; documented in `README.md`), `db:seed-jokes` (`seed-jokes.js`). The `:prod` jokes variants load `scripts/with-prod-jokes.js`.

## Browser tests
`npm run test:browser` starts `npm run dev -- -H 127.0.0.1` on `PLAYWRIGHT_PORT` (default 4173) with `reuseExistingServer: false`, or targets a running server when `PLAYWRIGHT_BASE_URL` is set. The server needs a migrated and seeded database. Locally:
1. `POSTGRES_URL= DATABASE_URL=postgresql://byjc:byjc_dev@127.0.0.1:5432/byjc npm run db:migrate`
2. `POSTGRES_URL= DATABASE_URL=<same url> node e2e/fixtures/seed.mjs` (idempotent; refuses a non-local host and refuses to run when `POSTGRES_URL` is set).
3. `PLAYWRIGHT_PORT=<port> POSTGRES_URL= DATABASE_URL=<same url> npm run test:browser`.
`playwright.config.mjs` gives the dev server test-only `ADMIN_JWT_SECRET`, `BLOG_API_SECRET`, an empty `POSTGRES_URL` and an `ADMIN_PASSWORD` bcrypt hash computed at load from `ADMIN_LOGIN_VALUE` (`ADMIN_JWT_SECRET` and `BLOG_API_SECRET` are random per run). `e2e/fixtures/data.mjs` exports the slugs, titles, admin login value and seeded content the specs use (three published posts, one draft, jokes with a top-10 entry, one comment). The CI `browser-smoke` job runs the same migrate, seed and test steps against a Postgres service.

Specs: `smoke.spec.js` (liveness), `post.spec.js` (a published post shows its title, body and code block; an unpublished post shows the not-found page, with HTTP status 200 because the post page streams behind `loading.js`), `admin-login.spec.js` (one wrong password gives "Invalid password" and stays on the login page), `post-delete.spec.js` (`DELETE /api/blogs/<slug>` is refused with 405 and the post is still served, because the route exports only `GET` and `PATCH`). The dev server is bound to `127.0.0.1` because Next blocks dev resources, and so page hydration, for a `127.0.0.1` origin when it listens on all addresses. Admin login allows five attempts per client address (the key is `local-development` outside production), refilling one per 30 seconds, so specs make at most one failed attempt and never submit the correct value.

## How scripts get env
Scripts are run with `node --env-file=.env.local`, so values come from a local `.env.local` (gitignored via `.env*.local`). `:prod` variants add `--import=./scripts/with-prod-*.js` to remap to production values. Never print or commit env values.

## Other files under `scripts/`
`run-migration.js`, `verify-legacy-migration.mjs` (needs an empty throwaway database), `migrate-json-to-pg.cjs` (loads `blog.json`). `add-jokes-bulk.test.js` and `migrate-json-to-pg.test.js` run under Vitest.

## Environment variable names read by the code
- Database (how they are used: "Connection setup" in `db-migrations.md`): `POSTGRES_URL`, `DATABASE_URL`, `PROD_DATABASE_URL`, `DATABASE_SSL_MODE`, `DATABASE_CA_CERT`, `DATABASE_CA_CERT_PATH`, `PGSSLROOTCERT`.
- Auth: `ADMIN_JWT_SECRET`, `ADMIN_PASSWORD` (a bcrypt hash), `BLOG_API_SECRET`, `BLOG_API_SECRET_PROD`.
- Rate limiting: `TRUSTED_PROXY_PLATFORM` (`cloudflare` or `none`) and `VERCEL`; see "Rate limiting" in `app-architecture.md`. `VERCEL_ENV` is also read.
- Site and scripts: `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_PROD_URL`, `BLOG_API_BASE_URL`, `BLOG_API_BASE_URL_PROD`, `BLOG_POST_PATH`, `JOKES_API_BASE_URL`, `JOKES_FILE`, `JOKES_BULK_DELAY_MS`, `NEXT_PUBLIC_EMAILJS_PUBLIC_KEY`, `NEXT_PUBLIC_EMAILJS_SERVICE_ID`, `NEXT_PUBLIC_EMAILJS_TEMPLATE_ID`.
- Compose only: `DB_PORT`, `APP_PORT`.
- Tooling: `ANALYZE` (bundle analyzer), `PLAYWRIGHT_BASE_URL`, `PLAYWRIGHT_PORT`, `NODE_ENV`, `NEXT_PHASE`.

In docker compose, `ADMIN_JWT_SECRET`, `BLOG_API_SECRET` and `ADMIN_PASSWORD` are generated at container start when unset (the password is printed once, only its hash is exported). Compose deliberately has no `env_file` and does not mount the repo root, so `.env.local` is not loaded into the container.
