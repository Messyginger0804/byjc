import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
// Provides the global AsyncLocalStorage that the cache code expects.
import 'next/dist/server/node-environment-baseline.js';
import { IncrementalCache } from 'next/dist/server/lib/incremental-cache/index.js';

const m = vi.hoisted(() => ({ threads: {}, reads: [], purge: vi.fn() }));
vi.mock('drizzle-orm', async (original) => ({
    ...await original(),
    eq: (column, value) => ({ column: column.name, value }),
    desc: (column) => ({ newestFirst: column.name }),
}));
vi.mock('@/lib/drizzle', () => ({
    default: { select: (columns) => ({ from: () => ({ where: ({ column, value }) => ({ orderBy: (...order) => ({ limit: async (limit) => {
        m.reads.push({ columns: Object.keys(columns), column, value, order, limit });
        const thread = m.threads[value];
        if (thread instanceof Error) throw thread;
        return thread.slice(0, limit);
    } }) }) }) }) },
}));
vi.mock('@/lib/revalidateBlogs', () => ({ purgeTagsTwice: m.purge }));

import { getPageComments, PAGE_COMMENTS, purgeComments } from './commentCache';

// `count` rows as the database returns them: newest first.
const thread = (post, count) => Array.from({ length: count }, (_, index) => ({
    id: count - index, name: 'Reader', body: `${post}-${count - index}`, created_at: new Date(Date.UTC(2026, 0, 1, 0, 0, count - index)),
}));
const bodies = async (id) => (await getPageComments(id)).comments.map((comment) => comment.body);

beforeAll(() => {
    // The real data cache of Next.js, in memory.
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
beforeEach(() => Object.assign(m, { reads: [] }));

describe('getPageComments', () => {
    it('reads the newest comments of the post in the order of the API and returns them oldest first', async () => {
        m.threads[1] = thread('a', 3);
        expect(await getPageComments(1)).toEqual({
            comments: [1, 2, 3].map((id) => ({ id, name: 'Reader', body: `a-${id}`, created_at: `2026-01-01T00:00:0${id}.000Z` })),
            complete: true,
        });
        expect(m.reads).toEqual([{
            columns: ['id', 'name', 'body', 'created_at'], column: 'blog_id', value: 1,
            order: [{ newestFirst: 'created_at' }, { newestFirst: 'id' }], limit: PAGE_COMMENTS + 1,
        }]);
    });

    it('keeps the threads of two posts apart, and reads each once', async () => {
        m.threads[11] = thread('eleven', 1);
        m.threads[12] = thread('twelve', 1);
        expect(await bodies(11)).toEqual(['eleven-1']);
        expect(await bodies(12)).toEqual(['twelve-1']);
        expect(await bodies(11)).toEqual(['eleven-1']);
        expect(m.reads).toHaveLength(2);
    });

    it.each([[PAGE_COMMENTS, true], [PAGE_COMMENTS + 1, false]])('with %i comments, complete is %s', async (count, complete) => {
        const id = 100 + count;
        m.threads[id] = thread('t', count);
        const result = await getPageComments(id);
        expect(result.complete).toBe(complete);
        expect(result.comments).toHaveLength(PAGE_COMMENTS);
        expect(result.comments.at(-1).body).toBe(`t-${count}`);
    });

    it('reads the thread again after its tag was purged, not after that of another post', async () => {
        m.threads[21] = thread('old', 1);
        expect(await bodies(21)).toEqual(['old-1']);
        m.threads[21] = thread('new', 1);
        // A purge in the millisecond of the entry does not count as later.
        await new Promise((resolve) => { setTimeout(resolve, 5); });
        await globalThis.__incrementalCache.revalidateTag(['comments:22'], { expire: 0 });
        expect(await bodies(21)).toEqual(['old-1']);
        await globalThis.__incrementalCache.revalidateTag(['comments:21'], { expire: 0 });
        expect(await bodies(21)).toEqual(['new-1']);
    });

    it('keeps the thread for a day at most', async () => {
        const set = vi.spyOn(globalThis.__incrementalCache, 'set');
        try {
            m.threads[23] = thread('day', 1);
            await getPageComments(23);
            expect(set.mock.calls.map(([, entry]) => entry.revalidate)).toEqual([86400]);
        } finally {
            set.mockRestore();
        }
    });

    it('passes a failed read on and does not store it', async () => {
        m.threads[13] = new Error('database away');
        await expect(getPageComments(13)).rejects.toThrow('database away');
        m.threads[13] = thread('back', 1);
        expect(await bodies(13)).toEqual(['back-1']);
    });
});

it('purges the tag of one post', () => {
    purgeComments(7);
    expect(m.purge.mock.calls).toEqual([['comments:7']]);
});
