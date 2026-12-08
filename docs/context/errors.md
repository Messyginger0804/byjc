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

## Minified React error #418 (args HTML) on the live home page
- Signature: `Minified React error #418; visit https://react.dev/errors/418?args[]=HTML`, logged on `/` only (Lighthouse mobile run, 2026-12-07, Next 16.4.2).
- Status: not fixed; not reproduced. Every row below was run with hydration confirmed (the footer clock, which is filled in only after mount, was present): production builds of this branch and of main (`next start`), `next dev -H 127.0.0.1`, phone viewport, Chicago and Tokyo time zones, de-DE locale, dark scheme with and without a stored theme, reduced motion, cold load and client navigation, seeded and empty database, and a local Lighthouse run. CPU x6 with a slow network was checked on both production builds. `e2e/home.spec.js` guards the home page.
- Harness trap: `next dev` listening on all addresses blocks `/_next` resources for a page opened on a 127.0.0.1 origin, so nothing hydrates and a hydration check passes on a page that never ran client code. `playwright.config.mjs` starts the dev server with `-H 127.0.0.1`, and the spec asserts the footer clock and no failed `/_next/static/` request before it checks the console.
- Guard proof: with a deliberate mismatch planted in a client component (not the reported error), the spec fails with React's "Hydration failed because the server rendered HTML didn't match the client"; with the plant removed it passes.
- Live check, 2026-12-08 16:28-16:30 UTC: 8 loads of the public home page (4 phone profile at 412x823, 4 desktop), each with the console and page errors recorded. 0 of 8 showed #418 or any console error. Every document came from the edge cache (`x-vercel-cache: HIT`, `age` 142-208 s, `x-nextjs-prerender: 1`, `x-matched-path: /`). So the error is intermittent or tied to something specific to the visit that day.
- Tried and failed: date formatting. The post dates on `/` are rendered by a server component, so they reach the browser as finished text and are not formatted again on the client.
- Next step: load the live home page in Chrome with the React development build or read the full #418 text and component stack in the browser console, and compare what production serves (post data, images, anything injected into the HTML) with the seed.
- Date: 2026-12-08
