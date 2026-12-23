import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

const cached = vi.hoisted(() => ({ calls: [] }));
vi.mock('next/cache', () => ({
    unstable_cache: (fn, key, options) => {
        cached.calls.push({ key, options });
        return fn;
    },
}));

import { applyWindow, MAX_WINDOW_SECONDS, NOT_FOUND_WINDOW_SECONDS, secondsUntilNext } from './publishWindow';

const NOW = Date.parse('2026-06-01T12:00:00.000Z');
const due = (ms) => ({ published_at: new Date(NOW + ms) });

describe('secondsUntilNext', () => {
    it('is the cap when nothing is scheduled', () => {
        expect(secondsUntilNext([], NOW)).toBe(MAX_WINDOW_SECONDS);
        expect(secondsUntilNext([due(-1), due(-86400000)], NOW)).toBe(MAX_WINDOW_SECONDS);
    });

    it('does not count a post that is due exactly now: it is visible', () => {
        expect(secondsUntilNext([due(0)], NOW)).toBe(MAX_WINDOW_SECONDS);
    });

    it('ends within two seconds after the publish time, never before it', () => {
        for (const ms of [1, 999, 1000, 1001, 29_500, 30_000]) {
            const seconds = secondsUntilNext([due(ms)], NOW);
            expect(seconds * 1000).toBeGreaterThan(ms);
            expect(seconds * 1000).toBeLessThanOrEqual(ms + 2000);
        }
    });

    it('follows the nearest scheduled post, whatever the order', () => {
        expect(secondsUntilNext([due(90_000), due(30_000), due(-5000), due(60_000)], NOW)).toBe(31);
    });

    it('is capped for a post scheduled further away', () => {
        expect(secondsUntilNext([due(30 * 86400_000)], NOW)).toBe(MAX_WINDOW_SECONDS);
        expect(secondsUntilNext([due(30_000)], NOW, 10)).toBe(10);
    });

    it('shrinks when the clock of this server runs ahead', () => {
        expect(secondsUntilNext([due(30_000)], NOW + 5000)).toBe(26);
        expect(secondsUntilNext([due(3000)], NOW + 5000)).toBe(MAX_WINDOW_SECONDS); // already visible to it
    });

    it('reads date strings, as the stored copy has them, and ignores a broken one', () => {
        const rows = [{ published_at: '2026-06-01T12:00:30.000Z' }, { published_at: 'not a date' }, { published_at: null }];
        expect(secondsUntilNext(rows, NOW)).toBe(31);
    });
});

describe('applyWindow', () => {
    it('makes one cached call with the given lifetime and a constant key', async () => {
        await applyWindow(31);
        await applyWindow(1);
        expect(cached.calls.map((call) => call.options.revalidate)).toEqual([31, 1]);
        expect(cached.calls[0].key).toEqual(cached.calls[1].key);
    });
});

describe('window constants', () => {
    it('keeps a stored 404 shorter than a page', () => {
        expect(NOT_FOUND_WINDOW_SECONDS).toBeLessThan(MAX_WINDOW_SECONDS);
    });

    // Next.js needs a literal in the file, so the pages cannot import the constant.
    it('is what every route that sets a window exports as `revalidate`', () => {
        const app = path.join(import.meta.dirname, '../app');
        const lists = [
            'page.js',
            'blogs/[[...index]]/page.js',
            'categories/[slug]/page.js',
            'feed.xml/[[...index]]/route.js',
            'sitemap.xml/[[...index]]/route.js',
        ];
        const files = readdirSync(app, { recursive: true }).filter((file) => /(^|\/)(page|route)\.js$/.test(file));
        expect(files).toEqual(expect.arrayContaining(lists));
        const source = (file) => readFileSync(path.join(app, file), 'utf8');
        const others = files.filter((file) => !lists.includes(file) && source(file).includes('@/lib/publishWindow'));
        for (const file of [...lists, ...others]) {
            expect(source(file), file).toMatch(new RegExp(`^export const revalidate = ${MAX_WINDOW_SECONDS};$`, 'm'));
        }
    });
});
