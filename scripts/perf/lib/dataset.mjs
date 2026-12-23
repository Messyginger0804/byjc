// Deterministic synthetic content shaped like production. No network, no clock, no Math.random.
import { readFileSync } from 'node:fs';

const SECTION_MARKER = /^<!-- section -->$/m;
const FENCE = /^```/gm;

// Measured on byjc.dev on 2026-12-22 (see README.md): the 18 published posts in listing order, with their own
// tags, image, date and featured slot. `bytes` and `fences` are measured where `measured` is set; the other
// posts use the median of the measured ones.
const PRODUCTION_POSTS = [
  { date: '2026-05-01', bytes: 13830, fences: 17, measured: true, image: 'react-hooks.png', tags: ['react', 'hooks', 'javascript', 'frontend', 'web development', 'tutorial'] },
  { date: '2026-05-01', bytes: 18977, fences: 21, measured: true, slug: 'perf-long-post', image: 'shopify.png', tags: ['shopify', 'hydrogen', 'liquid', 'ecommerce', 'web development', 'tutorial'] },
  { date: '2026-04-12', bytes: 6740, fences: 2, measured: true, image: 'vercelVScoolify.png', tags: ['deployment', 'devops', 'coolify', 'vercel', 'web development', 'software development'] },
  { date: '2025-02-21', image: 'tailwindcss.png', tags: ['TailwindCSS', 'software development', 'web development', 'responsive design', 'css styling', 'front-end development'] },
  { date: '2024-11-01', image: 'jwt.png', tags: ['JWT', 'Authentication', 'Security', 'Web Development'] },
  { date: '2024-11-01', image: 'redux.jpg', tags: ['Redux', 'React', 'State Management', 'Web Development'] },
  { date: '2024-10-01', bytes: 5647, fences: 4, measured: true, image: 'backend.jpg', tags: ['Backend Development', 'Web Architecture', 'Server', 'Controllers', 'Routes', 'Services'] },
  { date: '2024-09-01', bytes: 5799, fences: 4, measured: true, slot: 'featured-secondary-1', image: 'PostGreSQL-vs-MongoDB.jpg', tags: ['MongoDB', 'PostgreSQL', 'NoSQL', 'SQL', 'Data Aggregation'] },
  { date: '2024-08-13', bytes: 6714, fences: 18, measured: true, slot: 'featured-main', image: 'github.jpeg', tags: ['software development', 'git commands', 'version control'] },
  { date: '2024-03-30', image: 'AIimage.png', tags: ['AI for Developers', 'learning to code', 'AI Tools'] },
  { date: '2024-01-03', image: 'internship.png', tags: ['Internship', 'Professional Growth', 'Career Development'] },
  { date: '2023-10-24', image: 'emile-perron-xrVDYZRGdw4-unsplash.jpg', tags: ['intro blog', 'new begining', 'software development', 'web development'] },
  { date: '2023-07-05', image: 'reactCleanCode.jpg', tags: ['react development', 'javaScript development', 'learning to code', 'software development', 'web development'] },
  { date: '2023-05-15', image: 'corsBlog.jpg', tags: ['full stack web development', 'backend development', 'javaScript development', 'software development', 'web development', 'error debugging'] },
  { date: '2023-03-27', image: 'vite.jpg', tags: ['framkeworks', 'frontend developer', 'javaScript development', 'software development', 'web development', 'error debugging'] },
  { date: '2023-03-13', image: 'nextjsReact.jpeg', tags: ['full stack web development', 'javaScript development', 'software development', 'web development', 'Nextjs development', 'React development'] },
  { date: '2023-02-26', image: 'mapfunc.jpg', tags: ['javaScript development', 'software development', 'web development', 'error debugging'] },
  { date: '2023-01-20', bytes: 4048, fences: 4, measured: true, slug: 'perf-short-post', image: 'dynamicRouting.jpg', tags: ['Dynamic Routing', 'slug', 'SEO', 'Nextjs', 'software development', 'web development'] },
];
const DEFAULT_BYTES = 6714;
const DEFAULT_FENCES = 4;
const TITLE_LENGTH = 42; // production median
const DESCRIPTION_LENGTH = 137; // production median

export const DEFAULT_SHAPE = { posts: PRODUCTION_POSTS.length, jokes: 300, maxComments: 10, contentScale: 1 };
export const LONG_POST_SLUG = 'perf-long-post';
export const SHORT_POST_SLUG = 'perf-short-post';
export const CATEGORY_SLUG = 'software-development';

const WORDS = 'the server keeps a small cache so each page can answer quickly while the database stays idle and readers on slow phones still get useful text before any script has loaded or run'.split(' ');

/** mulberry32: small, fast and the same on every platform. */
export function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(items, random) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

const byteLength = (text) => Buffer.byteLength(text, 'utf8');
export const countFences = (text) => (text.match(FENCE) || []).length / 2;

function sentences(length, random) {
  let text = '';
  while (text.length < length) {
    const words = Array.from({ length: 12 }, () => WORDS[Math.floor(random() * WORDS.length)]).join(' ');
    text += `${text ? ' ' : ''}${words[0].toUpperCase()}${words.slice(1)}.`;
  }
  return text.slice(0, length).trimEnd().padEnd(length, '.');
}

function readSections() {
  const text = readFileSync(new URL('../fixtures/sections.md', import.meta.url), 'utf8');
  const sections = text.split(SECTION_MARKER).slice(1).map((section) => section.trim());
  return {
    code: sections.filter((section) => countFences(section) === 1).sort((a, b) => byteLength(a) - byteLength(b)),
    prose: sections.filter((section) => countFences(section) === 0),
  };
}

/** Markdown of exactly `bytes` bytes with exactly `fences` fenced blocks (as long as the smallest blocks fit). */
export function buildContent({ bytes, fences, random, sections = readSections() }) {
  // Dense posts can only hold the short blocks; roomy ones draw from all of them.
  const budget = fences ? (bytes * 0.75) / fences : 0;
  const fitting = sections.code.filter((section) => byteLength(section) <= budget);
  const pool = shuffle(fitting.length >= 3 ? fitting : sections.code.slice(0, 3), random);
  const code = Array.from({ length: fences }, (_, index) => pool[index % pool.length]);
  let used = code.reduce((sum, section) => sum + byteLength(section) + 2, 0);
  const prose = [];
  for (const section of shuffle(sections.prose, random)) {
    if (used + byteLength(section) + 2 > bytes - 40) continue;
    prose.push(section);
    used += byteLength(section) + 2;
  }
  const body = shuffle([...code, ...prose], random).join('\n\n');
  const missing = bytes - byteLength(body) - 2;
  return missing > 0 ? `${sentences(missing, random)}\n\n${body}` : body;
}

export function buildPosts({ posts = DEFAULT_SHAPE.posts, contentScale = DEFAULT_SHAPE.contentScale } = {}) {
  const sections = readSections();
  return Array.from({ length: posts }, (_, index) => {
    const shape = PRODUCTION_POSTS[index % PRODUCTION_POSTS.length];
    const cycle = Math.floor(index / PRODUCTION_POSTS.length);
    const random = createRandom(1000 + index);
    const number = String(index + 1).padStart(3, '0');
    const publishedAt = new Date(`${shape.date}T12:00:00Z`);
    publishedAt.setUTCMinutes(-index);
    return {
      slug: cycle === 0 && shape.slug ? shape.slug : `perf-sample-post-${number}-about-web-development`,
      title: `Perf Post ${number} ${sentences(TITLE_LENGTH - 14, random)}`,
      description: sentences(DESCRIPTION_LENGTH, random),
      content: buildContent({
        bytes: Math.round((shape.bytes ?? DEFAULT_BYTES) * contentScale),
        fences: shape.fences ?? DEFAULT_FENCES,
        random,
        sections,
      }),
      tags: shape.tags,
      imageUrl: `/blog-images/${shape.image}`,
      featuredSlot: cycle === 0 ? shape.slot ?? null : null,
      publishedAt: publishedAt.toISOString(),
    };
  });
}

export function buildComments(postCount, maxComments = DEFAULT_SHAPE.maxComments) {
  const random = createRandom(2000);
  return Array.from({ length: postCount }, (_, post) => (
    // Post n gets n mod (max + 1) comments, so every count from 0 to the maximum occurs.
    Array.from({ length: post % (maxComments + 1) }, (_unused, index) => ({
      name: `Perf Reader ${index + 1}`,
      body: sentences(40 + Math.floor(random() * 200), random),
      createdAt: new Date(Date.UTC(2026, 5, 1, post, index)).toISOString(),
    }))
  ));
}

export function buildJokes(count = DEFAULT_SHAPE.jokes) {
  const random = createRandom(3000);
  return Array.from({ length: count }, (_, index) => ({
    setup: `Perf joke ${index + 1}: ${sentences(30 + Math.floor(random() * 50), random)}`,
    punchline: sentences(20 + Math.floor(random() * 40), random),
    starred: index % 10 === 0,
    rank: index < 10 ? index + 1 : null,
  }));
}
