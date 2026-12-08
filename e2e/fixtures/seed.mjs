// Idempotent seed for browser tests. Run after `npm run db:migrate`:
//   POSTGRES_URL= DATABASE_URL=postgresql://... node e2e/fixtures/seed.mjs
// It refuses to run against anything but a local database and whenever POSTGRES_URL is set,
// so it can never write to a real database.
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { getDatabaseConfig } from '../../src/lib/databaseConfig.js';
import { CODE_POST, COMMENT, JOKES, PUBLISHED_POSTS, UNPUBLISHED_POST } from './data.mjs';

const SEED_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

export function assertSafeTarget(env = process.env) {
  if (env.POSTGRES_URL) {
    throw new Error('Refusing to seed: POSTGRES_URL is set. Run with POSTGRES_URL= (empty).');
  }
  if (!env.DATABASE_URL) {
    throw new Error('Refusing to seed: DATABASE_URL is not set.');
  }
  const hostname = new URL(env.DATABASE_URL).hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!SEED_HOSTS.has(hostname)) {
    throw new Error(`Refusing to seed: database host "${hostname}" is not local.`);
  }
  return getDatabaseConfig({ DATABASE_URL: env.DATABASE_URL });
}

function postContent(post) {
  if (post !== CODE_POST) return `${post.description}\n\nBody text for ${post.title}.`;
  return [
    `## ${post.heading}`,
    '',
    post.bodyText,
    '',
    '```js',
    post.codeText,
    '```',
    '',
    '## Another Section',
    '',
    'More seeded text.',
  ].join('\n');
}

export async function seed(client) {
  const posts = [
    ...PUBLISHED_POSTS.map((post, index) => ({ post, published: true, daysAgo: index + 1 })),
    { post: UNPUBLISHED_POST, published: false, daysAgo: 5 },
  ];
  for (const { post, published, daysAgo } of posts) {
    await client.query(
      `INSERT INTO blogs (title, description, content, slug, tags, is_published, published_at)
       VALUES ($1, $2, $3, $4, $5, $6, TIMESTAMPTZ '2026-01-01 00:00:00+00' - ($7 || ' days')::interval)
       ON CONFLICT (slug) DO UPDATE SET
         title = EXCLUDED.title, description = EXCLUDED.description, content = EXCLUDED.content,
         tags = EXCLUDED.tags, is_published = EXCLUDED.is_published, published_at = EXCLUDED.published_at
       WHERE (blogs.title, blogs.description, blogs.content, blogs.tags, blogs.is_published, blogs.published_at)
         IS DISTINCT FROM (EXCLUDED.title, EXCLUDED.description, EXCLUDED.content, EXCLUDED.tags, EXCLUDED.is_published, EXCLUDED.published_at)`,
      [post.title, post.description, postContent(post), post.slug, post.tags, published, String(daysAgo)],
    );
  }

  for (const joke of JOKES) {
    await client.query(
      `INSERT INTO jokes (setup, punchline, jc_starred, top10_rank)
       SELECT $1::text, $2::text, $3::boolean, $4::integer
       WHERE NOT EXISTS (SELECT 1 FROM jokes WHERE setup = $1::text)
       ON CONFLICT DO NOTHING`,
      [joke.setup, joke.punchline, joke.jc_starred, joke.top10_rank],
    );
  }

  await client.query(
    `INSERT INTO comments (blog_id, name, body)
     SELECT b.id, $2::text, $3::text FROM blogs b
     WHERE b.slug = $1 AND NOT EXISTS (
       SELECT 1 FROM comments c WHERE c.blog_id = b.id AND c.name = $2::text AND c.body = $3::text)`,
    [CODE_POST.slug, COMMENT.name, COMMENT.body],
  );
}

async function main() {
  const config = assertSafeTarget();
  const client = new pg.Client(config);
  await client.connect();
  try {
    await client.query('BEGIN');
    await seed(client);
    await client.query('COMMIT');
    console.log('Seeded browser-test data.');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    await client.end();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
