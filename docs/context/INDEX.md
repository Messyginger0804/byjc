# Context docs

- [app-architecture.md](app-architecture.md) : read when changing a page, API route, admin login, authentication, rate limiting, blog API call, caching of posts or jokes, or debugging a 401, 429 or 503
- [assets.md](assets.md) : read when adding or re-encoding an image or font, adding a blog cover or its social JPEG, or when the w6 asset budget fails
- [client-runtime.md](client-runtime.md) : read when changing the layout, header, footer, menu, an entrance or other animation, the theme script, link prefetching, the contact form or dialog, the portfolio carousel or the highlights ticker
- [content-markup.md](content-markup.md) : read when adding or changing an icon, printing a date, importing an image from code, or when the w9 budget fails
- [db-migrations.md](db-migrations.md) : read when changing db/schema.js, generating or applying a migration, editing the journal, or debugging database connection or TLS setup
- [dev-scripts.md](dev-scripts.md) : read when setting up the local stack, running a dev, test or lint command, using a script under scripts/, or adding an environment variable
- [edge-and-deploy.md](edge-and-deploy.md) : read when changing src/proxy.js or its matcher, a subdomain, redirects, headers or image settings in next.config.js, the resume download, the Dockerfile or .dockerignore, or when a production deployment was skipped
- [errors.md](errors.md) : read before proposing a fix for a rate-limit log line (rate_limit.*), a login lockout or 503, a failing `npm ci`, a Lighthouse CI run with no artifact, a failing Top 10 save, a flaky browser or page-load test, a home page without posts, or an "After deploy" `warm` run reporting cache misses
- [hero-scene.md](hero-scene.md) : read when changing the hero orb (src/components/Three), its 404 page copy, or its shaders, or debugging a missing or different-looking orb
- [perf-gates.md](perf-gates.md) : read when changing a GitHub workflow, a budget, tools/lighthouse/, scripts/after-deploy.mjs or its Cache-Control table, or when the Lighthouse, "After deploy" or daily query run fails
- [post-rendering.md](post-rendering.md) : read when changing the post page, Markdown, the sanitizer, code highlighting, the table of contents or comments, when `renderedMarkdown.test.jsx` asks for a new PIPELINE_VERSION, or when a deleted comment is still visible
