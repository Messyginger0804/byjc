// Loads the performance dataset into a LOCAL database. See README.md.
//   POSTGRES_URL= DATABASE_URL=postgresql://...@127.0.0.1:<port>/<db> npm run perf:seed -- [--reset]
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import pg from 'pg';
import { buildComments, buildJokes, buildPosts, DEFAULT_SHAPE } from './lib/dataset.mjs';
import { assertLocalDatabase } from './lib/safety.mjs';

const FOREIGN_ROWS = `
  SELECT (SELECT count(*) FROM blogs WHERE slug NOT LIKE 'perf-%')::int
       + (SELECT count(*) FROM comments WHERE name NOT LIKE 'Perf Reader %')::int
       + (SELECT count(*) FROM jokes WHERE setup NOT LIKE 'Perf joke %')::int AS total`;

export async function seed(env, { reset = false, ...shape } = {}) {
  const size = { ...DEFAULT_SHAPE, ...shape };
  const client = new pg.Client(assertLocalDatabase(env));
  await client.connect();
  try {
    const { rows: [foreign] } = await client.query(FOREIGN_ROWS);
    if (foreign.total > 0 && !reset) {
      throw new Error(`Refusing to seed: the database holds ${foreign.total} rows this seed did not create. `
        + 'Use a dedicated database, or pass --reset to delete every blog, comment, joke and rate-limit row.');
    }
    const posts = buildPosts(size);
    const comments = buildComments(posts.length, size.maxComments);
    const jokes = buildJokes(size.jokes);

    await client.query('BEGIN');
    try {
      // Restarting identities keeps ids, and so response bytes, the same on every run.
      await client.query('TRUNCATE blogs, comments, jokes, rate_limit_buckets RESTART IDENTITY');
      for (const [index, post] of posts.entries()) {
        const { rows: [{ id }] } = await client.query(
          `INSERT INTO blogs (title, description, content, slug, tags, image_url, is_published, featured_slot, published_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, true, $7, $8, $8) RETURNING id`,
          [post.title, post.description, post.content, post.slug, post.tags, post.imageUrl, post.featuredSlot, post.publishedAt],
        );
        for (const comment of comments[index]) {
          await client.query(
            'INSERT INTO comments (blog_id, name, body, created_at) VALUES ($1, $2, $3, $4)',
            [id, comment.name, comment.body, comment.createdAt],
          );
        }
      }
      for (const joke of jokes) {
        await client.query(
          'INSERT INTO jokes (setup, punchline, jc_starred, top10_rank) VALUES ($1, $2, $3, $4)',
          [joke.setup, joke.punchline, joke.starred, joke.rank],
        );
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
    await client.query('VACUUM ANALYZE blogs, comments, jokes, rate_limit_buckets');
    return {
      posts: posts.length,
      comments: comments.flat().length,
      jokes: jokes.length,
      contentBytes: posts.reduce((sum, post) => sum + Buffer.byteLength(post.content), 0),
      slugs: posts.map((post) => post.slug),
    };
  } finally {
    await client.end();
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      reset: { type: 'boolean', default: false },
      posts: { type: 'string', default: String(DEFAULT_SHAPE.posts) },
      jokes: { type: 'string', default: String(DEFAULT_SHAPE.jokes) },
      'max-comments': { type: 'string', default: String(DEFAULT_SHAPE.maxComments) },
      'content-scale': { type: 'string', default: String(DEFAULT_SHAPE.contentScale) },
    },
  });
  const result = await seed(process.env, {
    reset: values.reset,
    posts: Number(values.posts),
    jokes: Number(values.jokes),
    maxComments: Number(values['max-comments']),
    contentScale: Number(values['content-scale']),
  });
  process.stdout.write(`Seeded ${result.posts} posts (${result.contentBytes} content bytes), ${result.comments} comments, ${result.jokes} jokes.\n`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
