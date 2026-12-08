// @vitest-environment node
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const getPublishedBlogs = vi.fn();
const dbSelect = vi.fn(() => {
  throw new Error('page queried the database directly');
});

// Memoise like the data cache: the wrapped loader runs once per key until it is invalidated.
const caches = vi.hoisted(() => []);
vi.mock('next/cache', () => ({
  unstable_cache: (fn) => {
    const entry = { pending: undefined };
    caches.push(entry);
    return () => (entry.pending ??= fn().catch((error) => {
      entry.pending = undefined;
      throw error;
    }));
  },
}));
vi.mock('@/lib/queries/blogs', () => ({ getPublishedBlogs: (...a) => getPublishedBlogs(...a) }));
vi.mock('@/lib/drizzle', () => ({ default: { select: (...a) => dbSelect(...a) } }));
vi.mock('@/components/Home/HomeCover', () => ({ default: ({ blogs }) => <p>cover:{blogs.map((b) => b.title).join(',')}</p> }));
vi.mock('@/components/Home/FeaturedPosts', () => ({ default: () => <p>featured</p> }));
vi.mock('@/components/JsonLd', () => ({ default: () => null }));

import BlogsPage from './page';

const render = async () => renderToStaticMarkup(await BlogsPage());

describe('/blogs page', () => {
  beforeEach(() => {
    caches.forEach((entry) => { entry.pending = undefined; });
    getPublishedBlogs.mockReset();
    dbSelect.mockClear();
  });

  it('reads through the shared cache, so a repeat view runs no second query', async () => {
    getPublishedBlogs.mockResolvedValue([{ id: 1, title: 'First', tags: [] }]);
    const a = await render();
    const b = await render();
    expect(a).toContain('cover:First');
    expect(b).toBe(a);
    expect(getPublishedBlogs).toHaveBeenCalledTimes(1);
    expect(dbSelect).not.toHaveBeenCalled();
  });

  it('propagates a failed read so the error boundary shows, and does not cache the failure', async () => {
    getPublishedBlogs.mockRejectedValueOnce(new Error('db down'));
    await expect(BlogsPage()).rejects.toThrow('db down');
    getPublishedBlogs.mockResolvedValue([{ id: 2, title: 'Back', tags: [] }]);
    expect(await render()).toContain('cover:Back');
  });
});
