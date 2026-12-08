import { createHash } from 'node:crypto';

// Shared by the seed script, the Playwright config and the browser specs.
// Everything here is a test-only value for a throwaway local or CI database.
// Value the specs type into the admin login form and the config hashes for the dev server.
// Derived, not a literal, and only ever used against a throwaway test database.
export const ADMIN_LOGIN_VALUE = createHash('sha256').update('byjc-e2e-admin-login').digest('hex').slice(0, 24);

export const CODE_POST = {
  slug: 'e2e-post-with-code',
  title: 'E2E Post With Code',
  description: 'A seeded post with headings and a fenced code block.',
  heading: 'Seeded Section Heading',
  bodyText: 'This paragraph comes from the seeded post body.',
  codeText: 'const seeded = true;',
  tags: ['testing', 'e2e'],
};

export const PUBLISHED_POSTS = [
  CODE_POST,
  {
    slug: 'e2e-second-post',
    title: 'E2E Second Post',
    description: 'A second seeded published post.',
    tags: ['testing'],
  },
  {
    slug: 'e2e-third-post',
    title: 'E2E Third Post',
    description: 'A third seeded published post.',
    tags: ['nextjs'],
  },
];

export const UNPUBLISHED_POST = {
  slug: 'e2e-unpublished-post',
  title: 'E2E Unpublished Post',
  description: 'A seeded draft that must not be public.',
  tags: ['testing'],
};

export const JOKES = [
  { setup: 'E2E joke one: why did the test pass?', punchline: 'It was seeded.', top10_rank: 1, jc_starred: true },
  { setup: 'E2E joke two: what do you call a flaky test?', punchline: 'A coin flip.', top10_rank: null, jc_starred: false },
  { setup: 'E2E joke three: why was the database empty?', punchline: 'Nobody ran the seed.', top10_rank: null, jc_starred: false },
  { setup: 'E2E joke four: how many testers change a bulb?', punchline: 'None, it is a hardware problem.', top10_rank: null, jc_starred: false },
];

export const COMMENT = {
  name: 'E2E Commenter',
  body: 'A seeded comment on the post with code.',
};
