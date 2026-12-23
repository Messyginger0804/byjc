// @vitest-environment node
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const getPublishedRows = vi.fn();
const dbSelect = vi.fn(() => {
  throw new Error('page queried the database directly');
});
const windows = vi.hoisted(() => []);
const notFound = vi.fn(() => {
  throw new Error('NEXT_HTTP_ERROR_FALLBACK;404');
});

const caches = vi.hoisted(() => []);
vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
  unstable_cache: (fn, key, { revalidate }) => {
    if (key[0] === 'publish-window') return async () => { windows.push(revalidate); };
    const entry = { pending: undefined };
    caches.push(entry);
    return () => (entry.pending ??= fn().catch((error) => {
      entry.pending = undefined;
      throw error;
    }));
  },
}));
vi.mock('next/navigation', () => ({ notFound: () => notFound() }));
vi.mock('@/lib/queries/blogs', () => ({ getPublishedRows: (...a) => getPublishedRows(...a), getPublishedRowBySlug: vi.fn() }));
vi.mock('@/lib/drizzle', () => ({ default: { select: (...a) => dbSelect(...a) } }));
vi.mock('@/components/Blog/BlogLayoutThree', () => ({ default: ({ blog }) => <article>{blog.title}</article> }));
vi.mock('@/components/Blog/Categories', () => ({ default: ({ categories }) => <nav>{categories.join('|')}</nav> }));
vi.mock('@/components/JsonLd', () => ({ default: () => null }));
vi.mock('@/components/Motion', () => ({ Reveal: ({ children }) => <div>{children}</div> }));

import CategoryPage from './page';

const posts = [
  { id: 1, slug: 'a', title: 'Alpha', tags: ['React'], published_at: '2026-01-03T00:00:00Z' },
  { id: 2, slug: 'b', title: 'Beta', tags: ['Node JS', 'React'], published_at: '2026-01-02T00:00:00Z' },
  { id: 3, slug: 'c', title: 'Gamma', tags: [], published_at: '2026-01-01T00:00:00Z' },
];
const render = async (slug) => renderToStaticMarkup(await CategoryPage({ params: Promise.resolve({ slug }) }));

describe('/categories/[slug] page', () => {
  beforeEach(() => {
    caches.forEach((entry) => { entry.pending = undefined; });
    getPublishedRows.mockReset();
    getPublishedRows.mockResolvedValue(posts);
    dbSelect.mockClear();
    notFound.mockClear();
    windows.length = 0;
  });

  it('reads through the shared cache and keeps the post order for a known category', async () => {
    const out = await render('react');
    expect(out.indexOf('Alpha')).toBeGreaterThan(-1);
    expect(out.indexOf('Alpha')).toBeLessThan(out.indexOf('Beta'));
    expect(out).not.toContain('Gamma');
    await render('node-js');
    await render('all');
    expect(getPublishedRows).toHaveBeenCalledTimes(1);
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

  it('is stored for a day, or until the next scheduled post, which stays out of the list', async () => {
    await render('react');
    expect(windows).toEqual([86400]);

    caches.forEach((entry) => { entry.pending = undefined; });
    const soon = new Date(Date.now() + 30_000).toISOString();
    getPublishedRows.mockResolvedValue([{ id: 9, slug: 'soon', title: 'Soon', tags: ['React', 'Fresh'], published_at: soon }, ...posts]);
    const out = await render('react');
    expect(out).not.toContain('Soon');
    expect(out).not.toContain('fresh');
    expect(windows[1]).toBeLessThanOrEqual(31);
  });

  it('stores a missing category for an hour at most, and less when a post is due sooner', async () => {
    await expect(render('nope')).rejects.toThrow('404');
    expect(windows).toEqual([3600]);

    caches.forEach((entry) => { entry.pending = undefined; });
    getPublishedRows.mockResolvedValue([{ id: 9, slug: 'soon', title: 'Soon', tags: ['nope'], published_at: new Date(Date.now() + 30_000).toISOString() }]);
    await expect(render('nope')).rejects.toThrow('404');
    expect(windows[1]).toBeLessThanOrEqual(31);
  });

  it('still renders "all" when there are no posts yet', async () => {
    getPublishedRows.mockResolvedValue([]);
    expect(await render('all')).toContain('#all');
    expect(notFound).not.toHaveBeenCalled();
  });

  it('propagates a failed read instead of rendering an empty list', async () => {
    getPublishedRows.mockRejectedValue(new Error('db down'));
    await expect(render('react')).rejects.toThrow('db down');
    expect(notFound).not.toHaveBeenCalled();
  });
});
