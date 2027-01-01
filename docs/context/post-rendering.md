# Post page, Markdown and comments

`/blogs/[slug]` is one stored document: post, table of contents and comments. A visit asks the API for nothing and runs
no SQL. The lists, the tag `blogs` and `applyWindow` are described in `app-architecture.md` under "Caching".

## How long the page is kept

`loadPost` in `src/app/blogs/[slug]/page.js` decides, for the page and its metadata alike, before `notFound()` is called:

| Answer | Kept for |
| --- | --- |
| public post | a day |
| public post whose comments could not be read | 60 seconds |
| scheduled post (404) | until one to two seconds after it is due |
| unknown slug or draft (404, no query for the post) | an hour at most |
| in the list, but its row is gone (404) | 60 seconds |

The page answers every method except `OPTIONS` (400) like `GET`, and no method can store a wrong answer under its path.
A malformed encoding (`/blogs/%E0%A4%A`) is a 500.

## Markdown

`src/lib/renderedMarkdown.js` turns the text into a sanitized tree (hast) and stores it. Two steps, kept in two files so
that a page with a stored tree never loads the parser or Shiki:

1. `src/lib/safeMarkdownHast.js`, `markdownToHast`: parse, GFM, to HTML tree, **sanitize**, then heading ids, heading
   links and code colours. The order matters: nothing may be sanitized after the plugins that add ids and styles, and no
   content from the post may enter after the sanitizer.
2. `src/lib/safeMarkdown.js`, `renderSafeHast`: the list of allowed elements, the URL rules (`safeMarkdownUrl`: no
   `javascript:`, `data:` or protocol-relative address) and React elements. It runs on **every** render, also on a stored
   tree. react-markdown does this work; it is given the finished tree through a plugin.

`renderSafeMarkdown` is both steps without storage. `src/components/Blog/RenderMdx.js` maps images to `next/image`.

**What is stored.** The entry has no time limit and no tag: its key is a hash of the text plus `PIPELINE_VERSION`, a hash
of `safeMarkdownHast.js` and of every package `package-lock.json` locks behind it, each as its lockfile path plus its
locked version (`node_modules/...@x.y.z`). So moving or hoisting a package in the lockfile changes the hash even when
no version changes. After an update or move of one of those packages or an edit of that file, `renderedMarkdown.test.jsx`
fails and prints the new value; put it into `renderedMarkdown.js`.
Without that, posts would keep the output of the old sanitizer. Do not test around it.
The test says only that the code changed, not what changed in the output: for that, render the same Markdown with
main's lockfile and with the new one and compare the trees.

A comment renews the page with the stored tree. A `PATCH` of the post makes the tree again even when the text is the
same, because `revalidatePath` for a page also drops the data that page read. The largest tree of the real posts is
about 170 kB; Next.js stores no entry over 2 MB.

**Table of contents.** `computeToc` (`src/lib/toc.js`) reads the headings from the tree, so each entry has the id its
heading has. Headings inside quotes and lists and the one footnotes generate are left out. The reading time still comes
from the source text.

**Code.** Theme `github-dark`; `env` fences are highlighted as `dotenv`; an unknown language is plain text. Shiki leaves
the rest of a line plain when it takes over half a second, which would then be stored, so the limit is 5 seconds.
The Oniguruma engine stays: the JavaScript engine needed about 20% more CPU in a new process, saved only 7 to 13 MB, and
under load its output was not always the same.

## Comments

`src/lib/commentCache.js` reads the newest 31 comments of a post and puts at most 30 (`PAGE_COMMENTS`) into the page, in
the order of the API, oldest first. `complete` is false when there are more; `CommentsSection` then loads the thread
from `GET /api/comments/[blogSlug]` (newest 100) and shows no count until it has it. If the page could not read them,
the browser loads them the same way. Comments are part of the HTML, so search engines see them.

| Tag | Entries | Purged by |
| --- | --- | --- |
| `comments:<blog id>` | the comments of one post, and its page | `POST /api/comments/[blogSlug]` when a row was stored, `DELETE /api/admin/comments/[id]` |

- Both writes call `purgeComments`: at once, and again 12 seconds later (`purgeTagsTwice` in `src/lib/revalidateBlogs.js`,
  same delay, stop handling and reason as for posts). A slow page render that read the comments just before the write
  can show the old thread until then. Both routes need `maxDuration = 30` for it. A failed purge is logged as
  `cache.purge.failed`; the write still succeeds.
- A filled honeypot, a duplicate, a rejected or a limited comment purges nothing.
- In the browser, everything seen so far is kept and merged by id, so a refreshed page cannot double or drop a comment.
  After a stored comment and after a 409, `router.refresh()` renews the page in the router cache, which keeps pages for
  five minutes. A 409 also loads the thread.
- A visitor's own comments are also remembered in the tab for five and a half minutes (`postedHere`), because the refresh
  is not enough on a server without a CDN: the page's `stale-while-revalidate` reaches the browser there, and its cache
  answers the next in-site visit once with the old copy. Vercel sends browsers `max-age=0, must-revalidate`, so this does
  not happen there. The time covers the router cache plus the second purge. After it the page alone decides, so a comment
  that the admin deleted does not come back.
- Two known limits on a server without a CDN, not worked around: the first in-site return after that time can show the
  page once without the visitor's own comment, and a browser that had the page open before a comment was deleted can show
  the deleted comment once more when its visitor then posts one. The next reload is right in both cases.
- Comments of the same millisecond keep the order the server sent, which the database made from microseconds.
- Dates use `formatShortDate`, in the zone of the blog (America/Chicago), so server and browser print the same.

**A deleted comment that stays visible.** Deleting through `/admin/comments` on the production site removes it from the
next request. A row deleted any other way (SQL, the Supabase console, a preview or local admin on the same database), a
logged purge failure, or a restart of a self-hosted server right after the delete leaves the page as it was for up to
about 48 hours. Remedy: `PATCH /api/blogs/[slug]` for that post (saving it unchanged is enough) renews its comments too.
A tab that already shows the comment keeps it until the visitor leaves the post or reloads. An in-site return can show it
again for about five minutes: from the router cache, and in the tab it was posted from through `postedHere`.

**Database outage.** A purged page is rendered again from stored data, without comments, and tries again after a minute.
With nothing stored it answers 500, and nothing is stored then.

## Social image

`getOgImageUrl` uses the JPEG that `src/data/ogImages.json` names for a cover, else the cover itself, else the generated
card. The same address goes into the JSON-LD.
