import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getPublishedRows = vi.fn();
const getPublishedRowBySlug = vi.fn();
const cached = vi.hoisted(() => ({ keys: [], options: [] }));
vi.mock('next/cache', () => ({
    // Answers as the data cache does: the stored copy is JSON.
    unstable_cache: (fn, key, options) => {
        cached.keys.push(key);
        cached.options.push(options);
        return async (...args) => JSON.parse(JSON.stringify(await fn(...args)));
    },
    revalidatePath: vi.fn(),
    revalidateTag: vi.fn(),
}));
vi.mock('@/lib/queries/blogs', () => ({
    getPublishedRows: (...a) => getPublishedRows(...a),
    getPublishedRowBySlug: (...a) => getPublishedRowBySlug(...a),
}));

import { getPostContent, listVisible, resolvePost } from './publishedPosts';
import { MAX_WINDOW_SECONDS, NOT_FOUND_WINDOW_SECONDS } from './publishWindow';

const NOW = Date.parse('2026-06-01T12:00:00.000Z');
const row = (slug, ms, over = {}) => ({ slug, published_at: new Date(NOW + ms), updated_at: null, tags: [], ...over });

beforeEach(() => {
    getPublishedRows.mockReset();
    getPublishedRowBySlug.mockReset();
});
afterEach(() => vi.useRealTimers());

describe('listVisible', () => {
    it('never returns a scheduled post, and applies the limit after leaving them out', async () => {
        getPublishedRows.mockResolvedValue([row('f2', 60_000), row('f1', 30_000), row('a', -1000), row('b', -2000), row('c', -3000)]);
        const { posts, window } = await listVisible(NOW, 2);
        expect(posts.map((post) => post.slug)).toEqual(['a', 'b']);
        expect(window).toBe(31);
    });

    it('returns every public post without a limit, in the stored order', async () => {
        getPublishedRows.mockResolvedValue([row('a', -1000), row('b', -2000), row('c', -3000)]);
        expect((await listVisible(NOW)).posts.map((post) => post.slug)).toEqual(['a', 'b', 'c']);
    });

    it('either lists a post or counts it in the window, also one that is due a moment later', async () => {
        getPublishedRows.mockResolvedValue([row('next', 1), row('a', -1000)]);
        const before = await listVisible(NOW);
        expect(before.posts.map((post) => post.slug)).toEqual(['a']);
        expect(before.window).toBeLessThanOrEqual(2);

        const at = await listVisible(NOW + 1);
        expect(at.posts.map((post) => post.slug)).toEqual(['next', 'a']);
        expect(at.window).toBe(MAX_WINDOW_SECONDS);
    });

    // PostgreSQL accepts 'infinity' and years JavaScript has no date for; only direct SQL can write them.
    it('leaves out a post whose publish time is not a usable date, and keeps the rest', async () => {
        const broken = [new Date(NaN), Infinity, -Infinity, null].map((published_at, i) => row(`x${i}`, 0, { published_at }));
        getPublishedRows.mockResolvedValue([...broken, row('a', -1000, { updated_at: new Date(NaN) })]);
        const { posts, window } = await listVisible(NOW);
        expect(posts).toEqual([expect.objectContaining({ slug: 'a', updated_at: null })]);
        expect(window).toBe(MAX_WINDOW_SECONDS);
        await expect(resolvePost('x0', NOW)).resolves.toMatchObject({ state: 'unknown' });
    });

    it('passes a failed read on', async () => {
        getPublishedRows.mockRejectedValue(new Error('db down'));
        await expect(listVisible(NOW)).rejects.toThrow('db down');
    });
});

describe('resolvePost', () => {
    beforeEach(() => getPublishedRows.mockResolvedValue([row('soon', 30_000), row('later', 90_000), row('live', -1000)]));

    it('tells public, scheduled and unknown posts apart, each with its own window', async () => {
        await expect(resolvePost('live', NOW)).resolves.toEqual({ state: 'live', window: MAX_WINDOW_SECONDS });
        await expect(resolvePost('later', NOW)).resolves.toEqual({ state: 'scheduled', window: 91 });
        await expect(resolvePost('nope', NOW)).resolves.toEqual({ state: 'unknown', window: NOT_FOUND_WINDOW_SECONDS });
        await expect(resolvePost('soon', NOW + 30_000)).resolves.toMatchObject({ state: 'live' });
    });
});

describe('getPostContent', () => {
    it('returns a public post with its content and null for an unknown one', async () => {
        vi.useFakeTimers({ now: NOW });
        getPublishedRowBySlug.mockResolvedValueOnce(row('live', -1000, { content: 'Body', updated_at: new Date(NOW) })).mockResolvedValueOnce(null);
        await expect(getPostContent('live')).resolves.toMatchObject({
            slug: 'live', content: 'Body', published_at: '2026-06-01T11:59:59.000Z', updated_at: '2026-06-01T12:00:00.000Z',
        });
        await expect(getPostContent('nope')).resolves.toBeNull();
    });

    it('answers null for a post whose publish time is not a usable date', async () => {
        getPublishedRowBySlug.mockResolvedValue(row('x', 0, { published_at: new Date(NaN), content: 'Body' }));
        await expect(getPostContent('x')).resolves.toBeNull();
    });

    it('does not hand out a scheduled post', async () => {
        vi.useFakeTimers({ now: NOW });
        getPublishedRowBySlug.mockResolvedValue(row('soon', 30_000, { content: 'Body' }));
        await expect(getPostContent('soon')).resolves.toBeNull();
        vi.setSystemTime(NOW + 30_000);
        await expect(getPostContent('soon')).resolves.toMatchObject({ content: 'Body' });
    });
});

it('stores nothing without the blogs tag and a finite lifetime', () => {
    expect(cached.options).toHaveLength(2);
    for (const options of cached.options) expect(options).toEqual({ revalidate: MAX_WINDOW_SECONDS, tags: ['blogs'] });
});

// The list and a post are different shapes; under one key either could be handed out as the other.
it('keeps post contents under a different key from the post list', () => {
    expect(cached.keys).toHaveLength(2);
    expect(new Set(cached.keys.map((parts) => parts.join(','))).size).toBe(2);
});
