import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn(), after: vi.fn(), log: vi.fn(), sleep: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: m.revalidatePath, revalidateTag: m.revalidateTag }));
vi.mock('next/server', () => ({ after: m.after }));
vi.mock('node:timers/promises', () => ({ setTimeout: m.sleep }));
vi.mock('./logger.js', () => ({ log: m.log }));

import { purgeTagsTwice, revalidateBlogPaths, SECOND_PURGE_DELAY_MS } from './revalidateBlogs';

const purged = () => m.revalidatePath.mock.calls.map(([path]) => path);

beforeEach(() => {
    vi.resetAllMocks();
    m.sleep.mockResolvedValue();
});
afterEach(() => vi.restoreAllMocks());

// A server process that has just loaded the module: it listens for the stop signals, nothing has been written yet.
async function freshModule() {
    const { setTimeout: realSleep } = await vi.importActual('node:timers/promises');
    m.sleep.mockImplementation(realSleep);
    delete globalThis[Symbol.for('byjc.blogs.stop')];
    const others = new Map(SIGNALS.map((signal) => [signal, process.listeners(signal)]));
    vi.resetModules();
    const loaded = await import('./revalidateBlogs');
    const added = (signal) => process.listeners(signal).filter((listener) => !others.get(signal).includes(listener));
    const settle = () => Promise.race([
        Promise.all(m.after.mock.calls.map(([task]) => task())).then(() => 'done'),
        realSleep(1000, 'still waiting'),
    ]);
    const restore = () => SIGNALS.forEach((signal) => added(signal).forEach((l) => process.removeListener(signal, l)));
    return { loaded, added, settle, restore };
}
const SIGNALS = ['SIGTERM', 'SIGINT'];
// The signal is sent again with setImmediate: an assertion that it was not has to wait that turn out first.
const turn = () => new Promise((resolve) => setImmediate(resolve));

describe('stopping the server', () => {
    let server;
    beforeEach(async () => { server = await freshModule(); });
    afterEach(() => server.restore());

    // Raises the signal in a process that listens with this module and `other` only. The listeners of the test
    // runner and of the other copies of the module are set aside meanwhile, raw, so that one-time ones stay one-time.
    const raise = (signal, other, onKill = () => true) => {
        const aside = process.rawListeners(signal).filter((l) => {
            const listener = l.listener ?? l;
            return listener !== other && !server.added(signal).includes(listener);
        });
        aside.forEach((l) => process.removeListener(signal, l));
        const kill = vi.spyOn(process, 'kill').mockImplementation(onKill);
        try {
            process.emit(signal, signal);
        } finally {
            aside.forEach((l) => process.on(signal, l));
        }
        return kill;
    };

    // As Next.js does in a server process: its own listener, which finishes the requests and then exits.
    const stop = (signal) => {
        const serverListener = () => {};
        process.on(signal, serverListener);
        const kill = raise(signal, serverListener);
        process.removeListener(signal, serverListener);
        return kill;
    };

    it.each(SIGNALS)('%s ends a waiting purge at once, however many writes are waiting', async (signal) => {
        server.loaded.revalidateBlogPaths('one');
        server.loaded.revalidateBlogPaths('two');
        const done = server.settle();
        const kill = stop(signal);

        expect(await done).toBe('done');
        await turn();
        expect(m.revalidateTag).toHaveBeenCalledTimes(4);
        expect(kill).not.toHaveBeenCalled();
        expect(m.log).not.toHaveBeenCalled();
    });

    it.each(SIGNALS)('%s that arrives while the first write is still running is not missed', async (signal) => {
        stop(signal);
        server.loaded.revalidateBlogPaths('first');

        expect(await server.settle()).toBe('done');
        expect(m.revalidateTag).toHaveBeenCalledTimes(2);
    });

    it('listens once per process, also when the module is loaded again', async () => {
        vi.resetModules();
        await import('./revalidateBlogs');
        for (const signal of SIGNALS) expect(server.added(signal), signal).toHaveLength(1);
    });

    it.each(SIGNALS)('%s does not end the process itself while the server handles it', async (signal) => {
        const kill = stop(signal);
        await turn();
        expect(kill).not.toHaveBeenCalled();
    });

    // `raise` replaces process.kill until the test ends, and the signal is sent again only after a turn of the event
    // loop: each test that raises it with nothing else listening has to wait for that call.
    it.each(SIGNALS)('%s still ends a process where nothing else handles it', async (signal) => {
        const kill = raise(signal);
        await vi.waitFor(() => expect(kill).toHaveBeenCalledWith(process.pid, signal));
    });

    it.each(SIGNALS)('%s runs a waiting purge before it ends a process where nothing else handles it', async (signal) => {
        server.loaded.revalidateBlogPaths('one');
        const done = server.settle();
        let purgesAtKill;
        const kill = raise(signal, undefined, () => { purgesAtKill = m.revalidateTag.mock.calls.length; return true; });

        expect(await done).toBe('done');
        await vi.waitFor(() => expect(kill).toHaveBeenCalledWith(process.pid, signal));
        expect(purgesAtKill).toBe(2);
    });

    // A one-time listener is gone once it has run, so this module has to run before it to see it.
    it.each(SIGNALS)('%s does not end a process whose one-time listener was registered first', async (signal) => {
        server.restore();
        const earlier = () => {};
        process.once(signal, earlier);
        try {
            server = await freshModule();
            const kill = raise(signal, earlier);
            await turn();
            expect(kill).not.toHaveBeenCalled();
        } finally {
            process.removeListener(signal, earlier);
        }
    });
});

describe('revalidateBlogPaths', () => {
    it('expires the tag at once, and every list and both slugs', () => {
        revalidateBlogPaths('old', 'new');
        expect(m.revalidateTag).toHaveBeenCalledWith('blogs', { expire: 0 });
        expect(purged()).toEqual(['/blogs', '/', '/feed.xml', '/sitemap.xml', '/categories/[slug]', '/blogs/old', '/blogs/new']);
    });

    it('names a slug once and skips a missing one', () => {
        revalidateBlogPaths('same', 'same', undefined);
        expect(purged().filter((path) => path.startsWith('/blogs/'))).toEqual(['/blogs/same']);
    });

    it('purges again a few seconds after the response, for a render that stored old rows meanwhile', async () => {
        revalidateBlogPaths('post');
        const first = purged();
        expect(m.after).toHaveBeenCalledTimes(1);

        let wake;
        m.sleep.mockReturnValue(new Promise((resolve) => { wake = resolve; }));
        const second = m.after.mock.calls[0][0]();
        expect(m.sleep).toHaveBeenCalledWith(SECOND_PURGE_DELAY_MS, undefined, { signal: expect.any(AbortSignal) });
        expect(m.revalidateTag).toHaveBeenCalledTimes(1);
        wake();
        await second;
        expect(m.revalidateTag).toHaveBeenCalledTimes(2);
        expect(purged()).toEqual([...first, ...first]);
    });

    it('waits longer than a read may run, and the write routes may run longer than the wait', () => {
        const source = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');
        const statementTimeout = Number(source('./db.js').match(/statement_timeout=(\d+)/)[1]);
        expect(SECOND_PURGE_DELAY_MS).toBeGreaterThan(statementTimeout);
        for (const file of ['../app/api/blogs/route.js', '../app/api/blogs/[slug]/route.js']) {
            const seconds = Number(source(file).match(/^export const maxDuration = (\d+);$/m)?.[1]);
            expect(seconds * 1000, file).toBeGreaterThan(SECOND_PURGE_DELAY_MS + statementTimeout);
        }
    });

    it('logs and never throws: the write itself has succeeded', () => {
        m.revalidateTag.mockImplementation(() => { throw new Error('no cache'); });
        m.after.mockImplementation(() => { throw new Error('no request'); });
        expect(() => revalidateBlogPaths('post')).not.toThrow();
        expect(m.log).toHaveBeenCalledTimes(2);
        expect(m.log).toHaveBeenCalledWith('warn', 'blogs.revalidate.failed', expect.objectContaining({ error: expect.any(Error) }));
    });
});

describe('purgeTagsTwice', () => {
    it('expires the tags at once and again after the same delay, and touches no path', async () => {
        purgeTagsTwice('comments:7', 'other');
        const expired = [['comments:7', { expire: 0 }], ['other', { expire: 0 }]];
        expect(m.revalidateTag.mock.calls).toEqual(expired);
        expect(m.after).toHaveBeenCalledTimes(1);
        await m.after.mock.calls[0][0]();
        expect(m.sleep).toHaveBeenCalledWith(SECOND_PURGE_DELAY_MS, undefined, { signal: expect.any(AbortSignal) });
        expect(m.revalidateTag.mock.calls).toEqual([...expired, ...expired]);
        expect(m.revalidatePath).not.toHaveBeenCalled();
    });

    it('logs and never throws: the write itself has succeeded', () => {
        m.revalidateTag.mockImplementation(() => { throw new Error('no cache'); });
        m.after.mockImplementation(() => { throw new Error('no request'); });
        expect(() => purgeTagsTwice('comments:7')).not.toThrow();
        expect(m.log.mock.calls.map(([level, event]) => [level, event])).toEqual([
            ['warn', 'cache.purge.failed'], ['warn', 'cache.purge.failed'],
        ]);
    });

    it('has room to run after the response of each comment write', () => {
        for (const file of ['../app/api/comments/[blogSlug]/route.js', '../app/api/admin/comments/[id]/route.js']) {
            const seconds = Number(readFileSync(new URL(file, import.meta.url), 'utf8').match(/^export const maxDuration = (\d+);$/m)?.[1]);
            expect(seconds * 1000, file).toBeGreaterThan(SECOND_PURGE_DELAY_MS + 10_000);
        }
    });
});
