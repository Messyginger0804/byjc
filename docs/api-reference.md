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
CREATE INDEX blogs_slug_idx ON blogs(slug);
CREATE INDEX blogs_published_at_idx ON blogs(published_at DESC);
CREATE INDEX blogs_featured_slot_idx ON blogs(featured_slot);
```

---

## Endpoints

### GET /api/blogs

Returns all published blog posts, ordered by publication date (newest first).

**Authentication:** None

**Query Parameters:** None

**Response:**
```json
[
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
    "featured_slot": null
  }
]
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
- If the database is unavailable, `GET /api/blogs` returns an empty array `[]` rather than an error
- Single blog endpoints return `500` with error details in server logs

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
| author | string | Yes | Author name |
| tags | array | No | Array of tag strings |
| image_url | string | No | Path to featured image |
| slug | string | No | URL slug (auto-generated from title if not provided) |
| is_published | boolean | No | Default: true |
| featured_slot | string | No | One of: "featured-main", "featured-secondary-1", "featured-secondary-2" |
| published_at | string | No | Publication date (ISO format or YYYY-MM-DD, interpreted as CST) |

**Response:** Returns the created blog post with all fields.

**Example:**
```bash
curl -X POST https://www.byjc.dev/api/blogs \
  -H "Content-Type: application/json" \
  -H "x-blog-secret: <secret>" \
  -d '{"title":"New Post","description":"Description","content":"# Content","author":"Jeremy Ashley"}'
```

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

### GET /api/resume/download

Downloads the resume PDF file.

**Authentication:** None

**Response:** Binary PDF file with headers:
- `Content-Type: application/pdf`
- `Content-Disposition: attachment; filename="resume.pdf"`

**Example:**
```bash
curl -o resume.pdf https://www.byjc.dev/api/resume/download
```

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
npm run blog:feature -- --slug=my-post --slot=featured-main
```

### Migrate Blogs (development)

```bash
npm run blog:migrate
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

### DELETE /api/admin/comments/{id}

Permanently deletes one comment. `id` must be digits only (`400` otherwise). Returns `{ "success": true }`, or `404` when the comment does not exist.

### Comment form honeypot

`POST /api/comments/{blogSlug}` accepts an optional `hp_field` string. A non-empty value (whitespace counts) stores nothing and returns the normal `201` response shape with a throwaway negative `id`.
