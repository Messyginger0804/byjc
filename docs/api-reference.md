# API Reference

## Overview

This documents the REST API endpoints for Blogs by JC. All endpoints return JSON responses.

## Authentication

Some endpoints require a shared API secret. Send it in either of these request headers:

```
x-blog-secret: <secret>
```

```
Authorization: Bearer <secret>
```

If both are sent, `x-blog-secret` is used. The server compares the value with the `BLOG_API_SECRET` environment variable. For local development, set `BLOG_API_SECRET` in `.env.local`. For production, use `BLOG_API_SECRET_PROD`.

`GET /api/jokes` and `POST /api/jokes` also accept the secret (instead of an admin session), but only from `x-blog-secret`; the Bearer form is not read there.

**Failed attempts are limited.** A missing or wrong secret returns `401`. After 5 failed attempts from one client address, every request from that address, including one with the correct secret, returns `429 Too Many Requests` with a `Retry-After` header (seconds). The limit is a fixed window: the count resets in full 150 seconds after the first failure in the window, so the address is free again within 150 seconds. A correct secret never counts against the limit, and other addresses are not affected, except that addresses inside one IPv6 /64 share a bucket and, when the platform's client address cannot be trusted, all callers share one bucket. On `GET` and `POST /api/jokes`, only requests that send `x-blog-secret` are counted; a limited address with the correct secret is not given the secret's access and falls back to the admin session check.

---

## Database Schema

The application uses PostgreSQL with the following schema:

### blogs Table

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | SERIAL | PRIMARY KEY | Auto-incrementing ID |
| title | VARCHAR | NOT NULL | Blog post title |
| description | TEXT | NOT NULL | Short description for previews |
| content | TEXT | NOT NULL | Full MDX content |
| slug | VARCHAR | UNIQUE, NOT NULL | URL-friendly identifier |
| author | VARCHAR | DEFAULT 'JC Ashley' | Author name |
| tags | TEXT[] | DEFAULT '{}' | PostgreSQL array of tag strings |
| image_url | TEXT | | Path to featured image |
| is_published | BOOLEAN | DEFAULT true | Whether post is published |
| published_at | TIMESTAMPTZ | DEFAULT NOW() | Publication timestamp |
| featured_slot | VARCHAR(50) | | One of: featured-main, featured-secondary-1, featured-secondary-2 |
| updated_at | TIMESTAMPTZ | DEFAULT NOW() | Last update timestamp |

### Indexes

```sql
-- slug is indexed by its unique constraint, blogs_slug_unique
CREATE INDEX blogs_published_at_idx ON blogs(published_at);
CREATE UNIQUE INDEX blogs_featured_slot_unique ON blogs(featured_slot) WHERE featured_slot IS NOT NULL;
CREATE INDEX blogs_published_idx ON blogs(published_at, id) WHERE is_published = true;
CREATE INDEX blogs_featured_lookup_idx ON blogs(featured_slot, published_at) WHERE is_published = true;
```

---

## Endpoints

### GET /api/blogs

Returns published blog posts, ordered by publication date (newest first), one page at a time.

**Authentication:** None

**Query Parameters:** `page` (default 1) and `limit` (1-100, default 20)

**Response:**
```json
{
  "data": [
    {
      "id": 1,
      "title": "Blog Title",
      "description": "Short description",
      "slug": "blog-title",
      "author": "Jeremy Ashley",
      "tags": ["react", "nextjs"],
      "image_url": "/blog-images/post.jpg",
      "published_at": "2024-01-15T00:00:00.000Z",
      "updated_at": "2024-01-15T00:00:00.000Z",
      "is_published": true,
      "is_featured": false,
      "featured_slot": null
    }
  ],
  "meta": { "page": 1, "limit": 20, "total": 1, "pages": 1 }
}
```

**Example:**
```bash
curl https://www.byjc.dev/api/blogs
```

---

### GET /api/blogs/[slug]

Returns a single published blog post by slug.

**Authentication:** None

**URL Parameters:**
- `slug` (string): The blog post slug

**Response:**
```json
{
  "id": 1,
  "title": "Blog Title",
  "description": "Short description",
  "slug": "blog-title",
  "author": "Jeremy Ashley",
  "tags": ["react", "nextjs"],
  "image_url": "/blog-images/post.jpg",
  "content": "# MDX content here\n\nThis is the full blog post content in MDX format.",
  "published_at": "2024-01-15T00:00:00.000Z",
  "updated_at": "2024-01-15T00:00:00.000Z",
  "is_published": true,
  "featured_slot": "featured-main"
}
```

**Example:**
```bash
curl https://www.byjc.dev/api/blogs/my-first-post
```

**Errors:**
- `400`: Invalid slug
- `404`: Blog not found or not yet published
- `500`: Server error (see server logs for details)

---

### Error Handling

All endpoints return consistent error responses:

```json
{
  "error": "Error message"
}
```

**Database Errors:**
- If the database is unavailable, the blog endpoints return `500` with error details in server logs

**Debug Logging:**
- Server logs include `[API]` prefix for all blog API requests
- When a blog exists but is not visible, logs show: `Blog '[slug]' found but not visible: is_published=..., published_at=...`

---

### POST /api/blogs

Creates a new blog post.

**Authentication:** Required (`x-blog-secret: <secret>` or `Authorization: Bearer <secret>`; see Authentication for the `429` limit)

**Request Body:**
```json
{
  "title": "Blog Title",
  "description": "Short description",
  "content": "# MDX content here",
  "author": "Jeremy Ashley",
  "tags": ["react", "nextjs"],
  "image_url": "/blog-images/post.jpg",
  "slug": "blog-title",
  "is_published": true,
  "featured_slot": "featured-main",
  "published_at": "2024-01-15"
}
```

**Fields:**
| Field | Type | Required | Description |
|-------|------|----------|--------------|
| title | string | Yes | Blog post title |
| description | string | Yes | Short description for previews |
| content | string | Yes | MDX content |
| author | string | No | Author name (default: 'JC Ashley') |
| tags | array | No | Array of tag strings |
| image_url | string | No | Path to featured image |
| slug | string | Yes | URL slug: lowercase letters, digits and hyphens, at most 120 characters. The API does not generate one |
| is_published | boolean | No | Default: true |
| featured_slot | string | No | One of: "featured-main", "featured-secondary-1", "featured-secondary-2" |
| published_at | string | No | Publication date (ISO format or YYYY-MM-DD, interpreted as CST) |

**Response:** Returns the created blog post with all fields.

**Example:**
```bash
curl -X POST https://www.byjc.dev/api/blogs \
  -H "Content-Type: application/json" \
  -H "x-blog-secret: <secret>" \
  -d '{"title":"New Post","description":"Description","content":"# Content","slug":"new-post"}'
```

---

### POST /api/contact

Sends a visitor message as plain text to the server-configured recipient. This is an unauthenticated browser endpoint; the existing client-side EmailJS UI does not use it.

**Request requirements:**
- `Origin` is required and must be an exact `http` or `https` origin match for the request `Host`; a mismatch or missing header returns `403`.
- `Content-Type` must be `application/json` (parameters such as `charset=utf-8` are accepted); otherwise returns `415`.
- The JSON body is streamed with a hard 32 KiB cap. An oversized body returns `413`; malformed JSON returns `400`.

**Request Body:**
```json
{
  "name": "JC",
  "contact": "person@example.test",
  "message": "Hello"
}
```

`name`, `contact`, and `message` are required strings trimmed before validation. Their maximum lengths are 80, 254, and 5000 characters respectively; each must contain at least one character after trimming. `contact` accepts either phone or email text and does not enforce a format. Unknown fields are ignored for delivery. An optional `hp_field` is checked after validation: any value other than absent, `null`, or `""` returns the normal success response without sending mail (whitespace counts as filled).

**Deployment rules:**
- On Vercel (`VERCEL` is nonempty and not `0`), only `VERCEL_ENV=production` allows sending. Missing `VERCEL_ENV` or any other value blocks sending.
- Self-hosted (`VERCEL` is unset, empty, or `0`) can send when configured.
- `VERCEL_ENV=preview` always blocks sending, including on self-hosted deployments.
- Missing configuration or a blocked deployment returns `503` after Origin and Content-Type checks, before rate limiting or sending.

**Rate limit:** Requests are counted before the body is read or validated: 3 requests per client in a fixed 10-minute window starting with the first counted request. IPv6 traffic also consumes a shared /64 bucket with 4x capacity (12 requests) in its own fixed 10-minute window; either bucket can deny a request. An exhausted bucket returns `429` with `{ "error": "Too many messages. Please try again later." }` and `Retry-After` seconds remaining in the denying bucket's window. The limiter is fail-closed: unavailable client identity, database errors, or a missing `rate_limit_buckets` table return `503`. On a self-hosted production build (`VERCEL` unset, empty, or `0`, `NODE_ENV=production`), client identity requires `TRUSTED_PROXY_PLATFORM=cloudflare` or `none`: without either `getClientIp` throws, so the `503` comes after the configuration checks and before the body is read or validated, and `none` makes all visitors share one `contact:untrusted-proxy-global` bucket (3 requests per fixed 10-minute window in total). See "Deployment Notes" in [`README.md`](../README.md).

**Responses:**
- `200`: `{ "ok": true }` after a successful plain-text delivery or honeypot discard.
- `400`: `{ "error": "Invalid JSON" }`, or `{ "error": "Validation failed", "errors": [...] }`.
- `403`: `{ "error": "Forbidden" }` for a missing or non-matching `Origin`.
- `413`: `{ "error": "Message too large" }`.
- `415`: `{ "error": "Expected JSON" }`.
- `429`: rate limit exceeded as above.
- `502`: `{ "error": "Unable to send your message" }` when Resend rejects the request or returns an invalid response.
- `503`: `{ "error": "Contact form is temporarily unavailable" }` when configuration is missing, the deployment disallows sending, client identity/limiter is unavailable, or delivery throws.

Configuration is server-side `RESEND_API_KEY`, `CONTACT_EMAIL_FROM`, and `CONTACT_EMAIL_TO`; see [`docs/context/dev-scripts.md`](context/dev-scripts.md).

---

### PATCH /api/blogs/[slug]

Updates an existing blog post (currently only supports updating featured_slot).

**Authentication:** Required (`x-blog-secret: <secret>` or `Authorization: Bearer <secret>`; see Authentication for the `429` limit)

**URL Parameters:**
- `slug` (string): The blog post slug

**Request Body:**
```json
{
  "featured_slot": "featured-main"
}
```

**Fields:**
| Field | Type | Required | Description |
|-------|------|----------|--------------|
| featured_slot | string | No | One of: "featured-main", "featured-secondary-1", "featured-secondary-2", or null to remove |

**Example:**
```bash
curl -X PATCH https://www.byjc.dev/api/blogs/my-post \
  -H "Content-Type: application/json" \
  -H "x-blog-secret: <secret>" \
  -d '{"featured_slot": "featured-main"}'
```

---

### GET /api/blog-of-the-month

Returns the public post in the `featured-main` slot.

**Authentication:** None. Cross-origin reads are allowed for the site's own hosts and Chrome extensions; every answer has `Vary: Origin`.

**Response:**
```json
{
  "title": "Blog Title",
  "url": "https://www.byjc.dev/blogs/blog-title",
  "snippet": "Short description",
  "image": "/blog-images/post.jpg",
  "tags": ["react"]
}
```

The post comes from the stored post list, so a blog write through the API shows at once, a direct SQL edit does not (see "Caching" in `docs/context/app-architecture.md`), and a database outage goes unnoticed while a copy is stored.

**Errors:**
- `404`: No public post is in the slot
- `500`: The post list could not be read

---

### GET /feed.xml and GET /sitemap.xml

The RSS feed (25 newest public posts) and the sitemap (static pages and every public post), both `application/xml`. They are stored copies: a blog write through the API renews them at once, a scheduled post within seconds of its publish time. With no stored copy and no database they answer `500`. `GET` and `HEAD` only: `OPTIONS` gets `204`, `POST`, `PUT`, `PATCH` and `DELETE` get `405`, and paths below the two get `404`.

---

### GET /api/resume/download

Downloads the resume PDF file.

**Authentication:** None

**Response:** Binary PDF file with headers:
- `Content-Type: application/pdf`
- `Content-Disposition: attachment; filename="resume.pdf"`
- `Cache-Control: public, max-age=3600`
- `X-Robots-Tag: noindex, nofollow`

Prerendered at build time; `GET` and `HEAD` only (others: `405`).

**Example:**
```bash
curl -o resume.pdf https://www.byjc.dev/api/resume/download
```

---

### GET /api/jokes/deck/1

No auth. `200`: an array of up to 50 different jokes in random order, each `{ setup, punchline, isOneLiner }` (`punchline` is `null` for a one-liner); `[]` when there are none. A stored copy, kept for a day and purged by joke writes through the API. Any other version: `404`. `GET` and `HEAD`; `OPTIONS` gets `204`, `POST`, `PUT`, `PATCH` and `DELETE` get `405`, other methods `400`.

### GET /api/jokes/random

No auth. `200`: one joke in the same shape, or `null` when there are none. `Cache-Control: s-maxage=10`. CORS for `byjc.dev`, `www.byjc.dev` and Chrome extension origins; `OPTIONS` answers `204`. Both `200` and `204` have `Vary: Origin` for every origin, so a shared cache does not hand one origin's copy to another.

### GET /api/jokes (admin session or x-blog-secret)

Query `search`, `page`, `limit` (max 200). `200`: `{ data, meta: { page, limit, total, pages } }`, `Cache-Control: private, no-store`.

### PATCH /api/jokes/top10 (admin session)

Body `{ "jokeIds": [...] }`, at most 15 entries. Replaces the whole ranking: repeated ids count once in their first place, the first ten are ranked 1 to 10, `[]` clears the ranking. `200`: `{ savedCount, droppedCount, savedIds }`. `400`, ranking unchanged: not an array, more than 15 entries, an id that is not a positive integer, or an id that names no joke. Overlapping saves run one after the other, so each succeeds and the last one's list is left.

---

## Featured Slots

Blog posts can be featured in three slots:

| Slot | Description |
|------|-------------|
| featured-main | Main featured post (top of homepage) |
| featured-secondary-1 | Secondary featured post |
| featured-secondary-2 | Tertiary featured post |

Only one blog post can occupy each slot at a time. Assigning a new post to a slot automatically removes the previous post from that slot.

---

## CLI Commands

The project includes npm scripts for managing blogs:

### Create a Blog

```bash
npm run blog:create ./path/to/blog.md
```

This reads an MD file with YAML frontmatter and creates the blog via the API.

### Feature a Blog

```bash
npm run blog:feature -- --slug my-post --slot featured-main
```

---

## Comment Moderation (admin session)

These endpoints need the `admin_session` cookie from `POST /api/admin/login`. Without a valid session they return `401` and touch nothing.

### GET /api/admin/comments

Lists every comment, including those on unpublished or scheduled posts, newest first.

Query parameters: `limit` (integer 1-100, default 50) and `offset` (integer 0 or more, default 0). Anything else returns `400`.

```json
{
  "data": [
    { "id": 12, "name": "Alice", "body": "Nice post", "created_at": "2026-01-02T12:00:00.000Z", "blog_title": "My Post", "blog_slug": "my-post" }
  ],
  "hasMore": false
}
```

The answer is sent with `Cache-Control: private, no-store`.

### DELETE /api/admin/comments/{id}

Permanently deletes one comment. `id` must be digits only (`400` otherwise). Returns `{ "success": true }`, or `404` when the comment does not exist.

A stored comment and an admin delete renew the post page at once (and again 12 seconds later).

### Comment form honeypot

`POST /api/comments/{blogSlug}` accepts an optional `hp_field` string. A non-empty value (whitespace counts) stores nothing and returns the normal `201` response shape with a throwaway negative `id`.
