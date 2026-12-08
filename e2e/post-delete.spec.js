import { expect, test } from '@playwright/test';
import { CODE_POST } from './fixtures/data.mjs';

// The blogs/[slug] route has no delete handler, so Next answers 405. A caller cannot remove a post.
test('DELETE on a post is refused and the post is still there', async ({ request }) => {
  const url = `/api/blogs/${CODE_POST.slug}`;

  const refused = await request.delete(url);
  expect(refused.status()).toBe(405);

  const after = await request.get(url);
  expect(after.status()).toBe(200);
  const body = await after.json();
  expect(JSON.stringify(body)).toContain(CODE_POST.title);
});
