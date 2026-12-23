import { beforeEach, describe, expect, it, vi } from 'vitest';

const sent = vi.hoisted(() => []);
// The real query builder on a driver that only records what would be sent.
vi.mock('@/lib/drizzle', async () => {
    const { drizzle } = await import('drizzle-orm/pg-proxy');
    return { default: drizzle(async (text, params) => { sent.push({ text, params }); return { rows: [] }; }) };
});

import { getPublishedRowBySlug, getPublishedRows } from './blogs';

const where = ({ text }) => text.split(' where ')[1];

beforeEach(() => { sent.length = 0; });

// Both leave the publish time to the caller, so the draft filter is the only one in the database.
describe('reads behind the stored copies', () => {
    it('a post is read by its slug and only when it is published', async () => {
        expect(await getPublishedRowBySlug('draft')).toBeNull();
        expect(where(sent[0])).toBe('("blogs"."slug" = $1 and "blogs"."is_published" = $2)');
        expect(sent[0].params).toEqual(['draft', true]);
    });

    it('the list holds published posts only, newest first', async () => {
        expect(await getPublishedRows()).toEqual([]);
        expect(where(sent[0])).toBe('"blogs"."is_published" = $1 order by "blogs"."published_at" desc, "blogs"."id" desc');
        expect(sent[0].params).toEqual([true]);
    });
});
