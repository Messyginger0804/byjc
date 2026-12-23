// @vitest-environment node
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const getPublishedRows = vi.fn();
const windows = vi.hoisted(() => []);
const dbSelect = vi.fn(() => {
  throw new Error('page queried the database directly');
});

// Memoise like the data cache: the wrapped loader runs once per key until it is invalidated.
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
vi.mock('@/lib/queries/blogs', () => ({ getPublishedRows: (...a) => getPublishedRows(...a), getPublishedRowBySlug: vi.fn() }));
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('NEXT_HTTP_ERROR_FALLBACK;404'); } }));
vi.mock('@/lib/drizzle', () => ({ default: { select: (...a) => dbSelect(...a) } }));
vi.mock('@/components/Home/HomeCover', () => ({ default: ({ blogs }) => <p>cover:{blogs.map((b) => b.title).join(',')}</p> }));
vi.mock('@/components/Home/FeaturedPosts', () => ({ default: () => <p>featured</p> }));
vi.mock('@/components/JsonLd', () => ({ default: () => null }));

import BlogsPage, { generateStaticParams } from './page';

const page = (index) => BlogsPage({ params: Promise.resolve({ index }) });
const render = async (index) => renderToStaticMarkup(await page(index));
const PAST = '2026-01-01T00:00:00Z';

describe('/blogs page', () => {
  beforeEach(() => {
    caches.forEach((entry) => { entry.pending = undefined; });
    getPublishedRows.mockReset();
    dbSelect.mockClear();
    windows.length = 0;
  });

  it('reads through the shared cache, so a repeat view runs no second query', async () => {
    getPublishedRows.mockResolvedValue([{ id: 1, title: 'First', tags: [], published_at: PAST }]);
    const a = await render();
    const b = await render();
    expect(a).toContain('cover:First');
    expect(b).toBe(a);
    expect(getPublishedRows).toHaveBeenCalledTimes(1);
    expect(dbSelect).not.toHaveBeenCalled();
  });

  it('propagates a failed read so the error boundary shows, and does not cache the failure', async () => {
    getPublishedRows.mockRejectedValueOnce(new Error('db down'));
    await expect(page()).rejects.toThrow('db down');
    getPublishedRows.mockResolvedValue([{ id: 2, title: 'Back', tags: [], published_at: PAST }]);
    expect(await render()).toContain('cover:Back');
  });

  it('shows 50 posts at most, none before its time, and is stored until the next one is due', async () => {
    const soon = { id: 0, title: 'Soon', tags: [], published_at: new Date(Date.now() + 30_000).toISOString() };
    getPublishedRows.mockResolvedValue([soon, ...Array.from({ length: 60 }, (_, i) => ({ id: i + 1, title: `P${i + 1}`, tags: [], published_at: PAST }))]);
    const out = await render();
    expect(out).toContain('cover:P1,');
    expect(out).toContain('P50</p>');
    expect(windows).toHaveLength(1);
    expect(windows[0]).toBeLessThanOrEqual(31);
  });

  it('also answers for ["index"], the path Vercel may regenerate it with, and for nothing below', async () => {
    getPublishedRows.mockResolvedValue([{ id: 1, title: 'First', tags: [], published_at: PAST }]);
    expect(await render(['index'])).toBe(await render(undefined));
    await expect(page(['a', 'b'])).rejects.toThrow('404');
  });

  it('prerenders nothing, so a build needs no database', async () => {
    await expect(generateStaticParams()).resolves.toEqual([]);
    expect(getPublishedRows).not.toHaveBeenCalled();
  });
});
