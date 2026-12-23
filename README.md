# Blogs by JC - A Blog Site

Welcome to **Blogs by JC**, a blog site powered by [Next.js](https://nextjs.org/), [Tailwind CSS](https://tailwindcss.com/docs/installation), and [PostgreSQL](https://www.postgresql.org/). This project has evolved from MDX files to a database-driven approach for more dynamic content management.

## Project Overview

- **Project Name:** Blogs by JC
- **Framework:** [Next.js](https://nextjs.org/)
- **Styling:** [Tailwind CSS](https://tailwindcss.com/docs/installation)
- **Database:** [PostgreSQL](https://www.postgresql.org/) with [Supabase](https://supabase.com)
- **Developed By:** [Jeremy Ashley](https://jcashleyportfolio.netlify.app/)
- **Live Site:** https://www.byjc.dev
- **GitHub Repository:** [click here for repo](https://github.com/Messyginger0804/blogsbyjc)

## Features

**Blogs by JC** offers the following features:

- **Custom Design:** The site is tailored for a unique and engaging user experience.
- **Database-Driven:** Blog content is stored in PostgreSQL and fetched via API routes.
- **Dynamic Routing:** Utilizes Next.js dynamic routing for a smooth and dynamic user experience.
- **SEO Optimization:** Serves a generated `/sitemap.xml` and `/robots.txt` from the App Router for discoverability.
- **Admin API:** Secure API endpoints for creating and managing blog posts.

## Deployment Notes

- **Migrations are not run by the build.** Run `npm run db:migrate` (or `db:migrate:prod` from a trusted machine, after backing up the database) *before* promoting a deployment that includes new migrations. Migration `0006` creates `rate_limit_buckets`; if it is missing the rate limiter fails open and logs `rate_limit.table_missing` once per process, so the app keeps working but is unthrottled until you migrate. Admin login fails closed (503) on any other limiter/database error.
- **Blog cache freshness:** pages and feeds are stored copies. A blog write through the API renews `/`, `/blogs`, the post, `/categories/*`, `/feed.xml` and `/sitemap.xml` at once (and again 12 seconds later). A scheduled post appears in the lists, feed and sitemap within seconds of its publish time, and its own page opens within seconds of it as well (the first visit after that time may still get the old copy). Comments are part of the stored post page; one deleted with SQL stays visible for up to 48 hours unless the post is saved through the API. Any other change made without the API (direct SQL, a preview deployment) can stay hidden for up to 48 hours: send any `PATCH /api/blogs/[slug]` afterwards. A browser tab can show a list up to 5 minutes old.
- **Client identity for rate limiting** must come from a trusted proxy. On Vercel this is automatic. Set `TRUSTED_PROXY_PLATFORM=cloudflare` behind Cloudflare. For a production build with no trusted proxy (plain Docker, `next start`) set `TRUSTED_PROXY_PLATFORM=none`; all clients then share one rate-limit bucket, which means anonymous traffic can exhaust the admin login limit and lock the admin out for the window. Treat `none` as a last resort for local/proxy-less hosts, and prefer Cloudflare or another trusted proxy for any internet-facing deployment. `none` is ignored on Vercel (`VERCEL` set), where the platform client IP is always used, and a `rate_limit.none_ignored` warning is logged. Without any of these, rate-limited POSTs return 503 in production (and log `rate_limit.proxy_unconfigured`). Development and test (`NODE_ENV` not `production`) use a local fallback key.

## Bulk-loading jokes

`scripts/add-jokes-bulk.js` loads jokes from a JSON file: an array of `{ "setup": "...", "punchline": "..." }`
(setup up to 500 characters, punchline up to 1000). Invalid entries are reported and skipped. Jokes already on the
target (compared case-, punctuation- and whitespace-insensitively) and repeats within the file are skipped, so re-runs are safe.

```bash
# Local (uses BLOG_API_SECRET and JOKES_API_BASE_URL / NEXT_PUBLIC_SITE_URL from .env.local)
npm run jokes:add-bulk -- --file path.json --dry-run   # counts + first 5, sends nothing
npm run jokes:add-bulk -- --file path.json

# Production (maps NEXT_PUBLIC_PROD_URL and BLOG_API_SECRET_PROD); always dry-run first
npm run jokes:add-bulk:prod -- --file path.json --dry-run
npm run jokes:add-bulk:prod -- --file path.json
```

Options: `--file <path>` (or `JOKES_FILE`), `--dry-run`, `--delay-ms <n>` (or `JOKES_BULK_DELAY_MS`, default 3000).
A 429 response is retried up to 3 times with backoff.

## Technologies Used

In the creation of **Blogs by JC**, I made use of the following technologies:

- **Next.js:** A React framework for building server-rendered applications.
- **Tailwind CSS:** A utility-first CSS framework for rapid web development.
- **PostgreSQL:** A powerful, open source database system.
- **Supabase:** Hosted PostgreSQL database platform.

## How to Explore The Site

1. Open a web browser and visit https://www.byjc.dev/.

2. Browse through the blog posts and enjoy the content. New blogs are posted regularly.

## Challenges Faced
Creating Blogs by JC posed several challenges:

- First-Time Utilization: This project marked my first experience with Next.js and Tailwind CSS.
- Database Migration: Migrated from MDX files to PostgreSQL database for dynamic content management.
- Learning SQL: Implementing array_to_json() for proper PostgreSQL array handling in API responses.

## Future Plans
For Blogs by JC, I have the following plans for future improvements and enhancements:

- Enhanced Admin Dashboard: Build a proper admin interface for managing blog posts.
- Image Uploads: Implement cloud storage for blog images.
- Comments System: Add user authentication and comments for blog posts.

## License
Blogs by JC is open-source, and its code is available in the associated GitHub repository. You are welcome to use, modify, or distribute the code as per the project's license.

## Contact
If you have any questions, feedback, or would like to connect with me, you can reach out via [Linkedin](https://www.linkedin.com/in/jeremy-ashley-webdev/).

Thank you for visiting Blogs by JC, and I look forward to sharing more content and insights in the future!