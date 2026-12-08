import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const migrationsDir = path.resolve(import.meta.dirname, '../../db/migrations');
const { entries } = JSON.parse(readFileSync(path.join(migrationsDir, 'meta', '_journal.json'), 'utf8'));

const RLS_TABLES = [
    'blogs',
    'comments',
    'jokes',
    'rate_limit_buckets',
    'jokes_top10_rank_backup_0002',
    'blogs_featured_slot_backup_0004',
];

describe('migration journal', () => {
    const newest = entries[entries.length - 1];

    it('gives the newest entry the strictly largest when', () => {
        for (const earlier of entries.slice(0, -1)) {
            expect(newest.when).toBeGreaterThan(earlier.when);
        }
    });

    it('newest migration is the one that enables row level security', () => {
        expect(newest.tag).toMatch(/row_level_security|rls/i);
    });

    it('enables row level security on all six tables, with no policy and no FORCE', () => {
        const sql = readFileSync(path.join(migrationsDir, `${newest.tag}.sql`), 'utf8');
        for (const table of RLS_TABLES) {
            const pattern = new RegExp(`ALTER TABLE (IF EXISTS )?("?public"?\\.)?"?${table}"? ENABLE ROW LEVEL SECURITY`, 'i');
            expect(sql, table).toMatch(pattern);
        }
        expect(sql).not.toMatch(/CREATE POLICY/i);
        expect(sql).not.toMatch(/FORCE ROW LEVEL SECURITY/i);
    });
});
