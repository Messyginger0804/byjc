import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ stored: null, rows: [], query: null, later: [], revalidateTag: vi.fn(), after: vi.fn(), sleep: vi.fn(), log: vi.fn() }));

vi.mock('@/db/schema', () => ({ jokes: {} }));
vi.mock('@/lib/drizzle', () => ({ default: { select: () => ({ from: () => m.query() }) } }));
vi.mock('@/lib/logger', () => ({ log: m.log }));
// A one-entry cache: a fill stores its result when the query answers, and a purge drops what is stored.
vi.mock('next/cache', () => ({
    unstable_cache: (fn) => async () => (m.stored ??= await fn()),
    revalidateTag: m.revalidateTag,
}));
vi.mock('next/server', () => ({ after: m.after }));
vi.mock('node:timers/promises', () => ({ setTimeout: m.sleep }));

import { loadJokes, revalidateJokes } from './jokesDeck';
import { SECOND_PURGE_DELAY_MS } from './revalidateBlogs';

const runAfter = () => Promise.all(m.later.splice(0).map((task) => task()));

beforeEach(() => {
    vi.resetAllMocks();
    Object.assign(m, { stored: null, later: [], rows: [{ setup: 'old' }] });
    m.query = async () => m.rows;
    m.revalidateTag.mockImplementation(() => { m.stored = null; });
    m.after.mockImplementation((task) => m.later.push(task));
    m.sleep.mockResolvedValue();
});
afterEach(() => vi.restoreAllMocks());

describe('revalidateJokes', () => {
    it('drops a read that began before the write and was stored after the first purge', async () => {
        let answer;
        m.query = () => new Promise((resolve) => { answer = resolve; });
        const inFlight = loadJokes();
        m.query = async () => m.rows;

        m.rows = [{ setup: 'new' }];
        revalidateJokes();
        answer([{ setup: 'old' }]);
        await inFlight;
        await expect(loadJokes()).resolves.toEqual([{ setup: 'old' }]);

        await runAfter();
        await expect(loadJokes()).resolves.toEqual([{ setup: 'new' }]);
    });

    it('waits longer than a read may take before the second purge, and not past a server stop', async () => {
        revalidateJokes();
        expect(m.revalidateTag).toHaveBeenCalledTimes(1);
        await runAfter();
        expect(SECOND_PURGE_DELAY_MS).toBeGreaterThan(10_000);
        expect(m.sleep).toHaveBeenCalledWith(SECOND_PURGE_DELAY_MS, undefined, { signal: expect.any(AbortSignal) });
        expect(m.revalidateTag).toHaveBeenCalledTimes(2);

        m.sleep.mockRejectedValue(new Error('stopping'));
        revalidateJokes();
        await runAfter();
        expect(m.revalidateTag).toHaveBeenCalledTimes(4);
    });

    // The listeners belong to the shared helper (revalidateBlogs.js), so they are there before the first write.
    it.each(['SIGTERM', 'SIGINT'])('ends the wait for the second purge on %s, also when it came before the write', async (signal) => {
        const others = new Map(['SIGTERM', 'SIGINT'].map((name) => [name, process.listeners(name)]));
        const added = (name) => process.listeners(name).filter((listener) => !others.get(name).includes(listener));
        delete globalThis[Symbol.for('byjc.blogs.stop')];
        vi.resetModules();
        const fresh = await import('./jokesDeck');
        try {
            const waitSignal = async () => {
                fresh.revalidateJokes();
                await runAfter();
                return m.sleep.mock.calls.at(-1)[2].signal;
            };
            const waiting = await waitSignal();
            expect(waiting.aborted).toBe(false);
            expect(added(signal)).toHaveLength(1);
            added(signal)[0]();
            expect(waiting.aborted).toBe(true);
            expect((await waitSignal()).aborted).toBe(true);
        } finally {
            for (const name of others.keys()) added(name).forEach((listener) => process.removeListener(name, listener));
        }
    });

    it('listens for a stop as soon as the module is loaded, with one listener per signal for every module', async () => {
        const count = () => ['SIGTERM', 'SIGINT'].map((name) => process.listenerCount(name));
        const before = count();
        vi.resetModules();
        const fresh = await import('./jokesDeck');
        fresh.revalidateJokes();
        await runAfter();
        expect(count()).toEqual(before);
        expect(globalThis[Symbol.for('byjc.blogs.stop')]).toBeInstanceOf(AbortSignal);
    });

    it('only logs when a purge or the scheduling fails', async () => {
        m.revalidateTag.mockImplementation(() => { throw new Error('no store'); });
        m.after.mockImplementation(() => { throw new Error('outside a request'); });
        expect(() => revalidateJokes()).not.toThrow();
        expect(m.log).toHaveBeenCalledWith('warn', 'jokes.revalidate.failed', expect.anything());
    });

    it('logs a failure to schedule the second purge as a joke event', () => {
        m.after.mockImplementation(() => { throw new Error('outside a request'); });
        revalidateJokes();
        expect(m.log.mock.calls.map(([level, event]) => [level, event])).toEqual([['warn', 'jokes.revalidate.failed']]);
    });

    it.each(['route.js', '[id]/route.js'])('leaves the write route %s time for the second purge', (file) => {
        const source = readFileSync(new URL(`../app/api/jokes/${file}`, import.meta.url), 'utf8');
        const seconds = Number(source.match(/^export const maxDuration = (\d+);$/m)?.[1]);
        expect(seconds * 1000).toBeGreaterThan(SECOND_PURGE_DELAY_MS + 5_000);
    });
});
