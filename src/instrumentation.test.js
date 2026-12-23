import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { register } from './instrumentation.js';

const answer = (window) => new Response('', { headers: { 'cache-control': `s-maxage=${window}, stale-while-revalidate=31535999` } });
let fetch;
let warn;

beforeEach(() => {
    vi.useFakeTimers();
    fetch = vi.fn().mockResolvedValue(answer(86400));
    vi.stubGlobal('fetch', fetch);
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubEnv('NEXT_RUNTIME', 'nodejs');
    vi.stubEnv('WARM_HOME_PAGE', '1');
    vi.stubEnv('PORT', '3456');
});
afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
});

const start = async () => {
    expect(register()).toBeUndefined(); // The server must not wait for it.
    await vi.advanceTimersByTimeAsync(120_000);
};

describe('register', () => {
    it.each([['WARM_HOME_PAGE', ''], ['NEXT_RUNTIME', 'edge']])('does nothing when %s is "%s"', async (name, value) => {
        vi.stubEnv(name, value);
        await start();
        expect(fetch).not.toHaveBeenCalled();
    });

    it('asks its own server for the home document once, when the stored copy is a full one', async () => {
        await start();
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(fetch.mock.calls[0][0]).toBe('http://127.0.0.1:3456/');
        expect(fetch.mock.calls[0][1].headers).toBeUndefined();
        expect(warn).not.toHaveBeenCalled();
    });

    it('asks again while the server is not listening or still answers with the copy of the build', async () => {
        fetch.mockRejectedValueOnce(new TypeError('fetch failed')).mockResolvedValueOnce(answer(1));
        await start();
        expect(fetch).toHaveBeenCalledTimes(3);
        expect(warn).not.toHaveBeenCalled();
    });

    // Next keeps the copy for three seconds, not one, once a read for it has failed (database not reachable yet).
    it('keeps asking after a failed read, which makes Next keep the copy of the build for a few seconds', async () => {
        fetch.mockResolvedValueOnce(answer(1)).mockResolvedValueOnce(answer(3)).mockResolvedValueOnce(answer(3));
        await start();
        expect(fetch).toHaveBeenCalledTimes(4);
        expect(warn).not.toHaveBeenCalled();
    });

    it('asks again after an error status', async () => {
        fetch.mockResolvedValueOnce(new Response('', { status: 500, headers: answer(86400).headers }));
        await start();
        expect(fetch).toHaveBeenCalledTimes(2);
        expect(warn).not.toHaveBeenCalled();
    });

    it.each([1, 2, 3])('gives up after a few attempts at a window of %s s and says so', async (window) => {
        fetch.mockImplementation(async () => answer(window));
        await start();
        expect(fetch).toHaveBeenCalledTimes(10);
        expect(warn).toHaveBeenCalledTimes(1);
        expect(warn.mock.calls[0][0]).toContain('home.warm.failed');
    });

    it('takes a longer window that starts with the same digit for a full copy', async () => {
        fetch.mockResolvedValue(answer(3600));
        await start();
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(warn).not.toHaveBeenCalled();
    });

    it('gives up on a request that gets no answer and asks again', async () => {
        // `AbortSignal.timeout` runs on a clock the fake timers do not drive.
        vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
            const controller = new AbortController();
            setTimeout(() => controller.abort(new Error('timed out')), ms);
            return controller.signal;
        });
        fetch.mockImplementationOnce((url, { signal }) => new Promise((resolve, reject) => {
            signal?.addEventListener('abort', () => reject(signal.reason));
        }));
        await start();
        expect(fetch).toHaveBeenCalledTimes(2);
        expect(warn).not.toHaveBeenCalled();
    });

    it('is switched on by the Dockerfile, after the build has run the server once', () => {
        const dockerfile = readFileSync(path.join(import.meta.dirname, '../Dockerfile'), 'utf8');
        expect(dockerfile.indexOf('ENV WARM_HOME_PAGE=1')).toBeGreaterThan(dockerfile.indexOf('RUN PORT=3999'));
    });
});
