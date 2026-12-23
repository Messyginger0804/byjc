import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
// Provides the global AsyncLocalStorage that the cache code expects.
import 'next/dist/server/node-environment-baseline.js';
import { IncrementalCache } from 'next/dist/server/lib/incremental-cache/index.js';

// The real data cache of Next.js, in memory, with a two-second window in place of a day.
vi.mock('@/lib/publishWindow', async (original) => ({ ...await original(), MAX_WINDOW_SECONDS: 2 }));
const getPublishedRows = vi.fn();
vi.mock('@/lib/queries/blogs', () => ({ getPublishedRows: () => getPublishedRows(), getPublishedRowBySlug: vi.fn() }));

import { listVisible } from './publishedPosts';

const rows = (title) => [{ slug: 'a', title, published_at: new Date('2026-01-01T00:00:00Z'), updated_at: null }];
const title = async () => (await listVisible(Date.now())).posts[0].title;
const seconds = (count) => new Promise((resolve) => { setTimeout(resolve, count * 1000); });

beforeAll(() => {
    globalThis.__incrementalCache = new IncrementalCache({
        dev: false,
        minimalMode: false,
        flushToDisk: false,
        requestHeaders: {},
        serverDistDir: '/nonexistent',
        maxMemoryCacheSize: 1024 * 1024,
        fs: { existsSync: () => false, readFile: async () => { throw new Error('no file'); }, stat: async () => { throw new Error('no file'); } },
        previewProps: { previewModeId: 'test' }, // any value: a missing one looks like an on-demand revalidation
        prerenderManifest: { version: 4, routes: {}, dynamicRoutes: {}, notFoundRoutes: [] },
    });
});
afterAll(() => { delete globalThis.__incrementalCache; });
beforeEach(() => getPublishedRows.mockReset());

it('reads the database once per window and then picks up a change nobody announced', async () => {
    getPublishedRows.mockResolvedValue(rows('Old'));
    expect(await title()).toBe('Old');
    getPublishedRows.mockResolvedValue(rows('Edited with SQL'));
    expect(await title()).toBe('Old');
    expect(getPublishedRows).toHaveBeenCalledTimes(1);

    await seconds(2.2);
    expect(await title()).toBe('Edited with SQL');
    expect(getPublishedRows).toHaveBeenCalledTimes(2);
});
