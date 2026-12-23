import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const listVisible = vi.fn();
const applyWindow = vi.fn();
const log = vi.fn();

vi.mock('@/lib/publishedPosts', () => ({ listVisible: (...a) => listVisible(...a) }));
vi.mock('@/lib/publishWindow', () => ({ applyWindow: (...a) => applyWindow(...a) }));
vi.mock('@/lib/logger', () => ({ log: (...a) => log(...a) }));

const { loadLatestPosts } = await import('./latestPosts.js');

describe('loadLatestPosts', () => {
    beforeEach(() => {
        listVisible.mockReset();
        applyWindow.mockReset();
        log.mockReset();
    });
    afterEach(() => vi.unstubAllEnvs());

    it('returns the newest posts, capped at the requested count, and keeps the page until the next publish time', async () => {
        listVisible.mockResolvedValue({ posts: [{ slug: 'a' }, { slug: 'b' }, { slug: 'c' }, { slug: 'd' }, { slug: 'e' }], window: 42 });
        const posts = await loadLatestPosts(4);
        expect(posts.map((p) => p.slug)).toEqual(['a', 'b', 'c', 'd']);
        expect(listVisible).toHaveBeenCalledWith(expect.any(Number), 8);
        expect(applyWindow.mock.calls).toEqual([[42]]);
    });

    it('build phase: fails soft, resolving to [], and has the page without posts renewed by the first visit', async () => {
        vi.stubEnv('NEXT_PHASE', 'phase-production-build');
        listVisible.mockRejectedValue(new Error('connection refused'));
        await expect(loadLatestPosts()).resolves.toEqual([]);
        expect(log).toHaveBeenCalledWith('warn', 'home.latest_posts.failed', expect.objectContaining({ error: expect.any(Error) }));
        expect(applyWindow.mock.calls).toEqual([[1]]);
    });

    it('runtime: rethrows so ISR keeps the last good page, without caching an empty result', async () => {
        vi.stubEnv('NEXT_PHASE', 'phase-production-server');
        listVisible.mockRejectedValue(new Error('connection refused'));
        await expect(loadLatestPosts()).rejects.toThrow('connection refused');
        expect(log).not.toHaveBeenCalled();
        expect(applyWindow).not.toHaveBeenCalled();
    });
});
