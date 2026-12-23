import { randomBytes } from 'node:crypto';
import { expect } from '@playwright/test';
import { SCHEDULED_SLUG_PREFIX } from './data.mjs';

/**
 * Creates a post that is due `secondsFromNow` seconds from now, through POST /api/blogs, so the server purges
 * what it would purge for any new post. `request` is Playwright's request fixture. The next seed removes it.
 */
export async function createScheduledPost(request, { secondsFromNow, tags = ['testing'] }) {
  const id = randomBytes(6).toString('hex');
  const post = {
    slug: `${SCHEDULED_SLUG_PREFIX}${id}`,
    title: `E2E Scheduled Post ${id}`,
    description: 'A post that a spec scheduled.',
    content: `Body of the scheduled post ${id}.`,
    tags,
    published_at: new Date(Date.now() + secondsFromNow * 1000).toISOString(),
  };
  const response = await request.post('/api/blogs', {
    headers: { 'x-blog-secret': process.env.E2E_BLOG_API_SECRET },
    data: post,
  });
  if (response.status() !== 201) throw new Error(`POST /api/blogs answered ${response.status()}: ${await response.text()}`);
  return post;
}

/**
 * Waits until each of `routes` shows a post that is already due. A visit of another test that read the posts just
 * before this one was written can store its page after the write's purge; the second purge, 12 seconds later, drops it.
 */
export async function waitUntilListed(request, { slug }, routes = ['/blogs']) {
  for (const route of routes) {
    await expect.poll(async () => (await request.get(route)).text(), { message: route, timeout: 20_000 }).toContain(`/blogs/${slug}`);
  }
}
