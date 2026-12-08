// @vitest-environment node
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const getPublishedBlogs = vi.fn();
const dbSelect = vi.fn(() => {
  throw new Error('page queried the database directly');
});
const notFound = vi.fn(() => {
  throw new Error('NEXT_HTTP_ERROR_FALLBACK;404');
});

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
vi.mock('next/navigation', () => ({ notFound: () => notFound() }));
vi.mock('@/lib/queries/blogs', () => ({ getPublishedBlogs: (...a) => getPublishedBlogs(...a) }));
vi.mock('@/lib/drizzle', () => ({ default: { select: (...a) => dbSelect(...a) } }));
vi.mock('@/components/Blog/BlogLayoutThree', () => ({ default: ({ blog }) => <article>{blog.title}</article> }));
vi.mock('@/components/Blog/Categories', () => ({ default: ({ categories }) => <nav>{categories.join('|')}</nav> }));
vi.mock('@/components/JsonLd', () => ({ default: () => null }));
vi.mock('@/components/Motion', () => ({ Reveal: ({ children }) => <div>{children}</div> }));

import CategoryPage from './page';

const posts = [
  { id: 1, slug: 'a', title: 'Alpha', tags: ['React'] },
  { id: 2, slug: 'b', title: 'Beta', tags: ['Node JS', 'React'] },
  { id: 3, slug: 'c', title: 'Gamma', tags: [] },
];
const render = async (slug) => renderToStaticMarkup(await CategoryPage({ params: Promise.resolve({ slug }) }));

describe('/categories/[slug] page', () => {
  beforeEach(() => {
    caches.forEach((entry) => { entry.pending = undefined; });
    getPublishedBlogs.mockReset();
    getPublishedBlogs.mockResolvedValue(posts);
    dbSelect.mockClear();
    notFound.mockClear();
  });

  it('reads through the shared cache and keeps the post order for a known category', async () => {
    const out = await render('react');
    expect(out.indexOf('Alpha')).toBeGreaterThan(-1);
    expect(out.indexOf('Alpha')).toBeLessThan(out.indexOf('Beta'));
    expect(out).not.toContain('Gamma');
    await render('node-js');
    await render('all');
    expect(getPublishedBlogs).toHaveBeenCalledTimes(1);
    expect(dbSelect).not.toHaveBeenCalled();
  });

  it('lists every post under "all" and posts without tags under General', async () => {
    const all = await render('all');
    expect(all).toContain('Gamma');
    expect(all).toContain('all|react|node-js|general');
    expect(await render('general')).toContain('Gamma');
  });

  it('calls notFound for a slug no published post uses', async () => {
    await expect(render('nope')).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404');
    expect(notFound).toHaveBeenCalledTimes(1);
  });

  it('still renders "all" when there are no posts yet', async () => {
    getPublishedBlogs.mockResolvedValue([]);
    expect(await render('all')).toContain('#all');
    expect(notFound).not.toHaveBeenCalled();
  });

  it('propagates a failed read instead of rendering an empty list', async () => {
    getPublishedBlogs.mockRejectedValue(new Error('db down'));
    await expect(render('react')).rejects.toThrow('db down');
    expect(notFound).not.toHaveBeenCalled();
  });
});
