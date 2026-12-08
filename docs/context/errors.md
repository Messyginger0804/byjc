# Error log

Format: signature, cause, fix, date. Policies and quirks that are not failures live in the topic docs.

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
