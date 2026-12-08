// Proves the row level security migration with roles that cannot bypass it.
//
// A superuser (the default local and CI user) ignores row level security, so a check run as that user
// proves nothing. This script creates a fresh database, an owner role (NOSUPERUSER NOBYPASSRLS) that owns
// it and applies the migrations, and a reader role (NOSUPERUSER NOBYPASSRLS) that owns nothing but has
// SELECT and INSERT on every table, then asserts what each role can see and do.
//
// Usage (needs an admin role that may CREATE ROLE and CREATE DATABASE; the URL is read from the env and never printed):
//   RLS_ADMIN_URL=postgresql://admin:pw@127.0.0.1:5432/postgres node scripts/verify-rls.mjs
// Refuses a non-loopback host unless RLS_ALLOW_REMOTE=1.
// Optional: RLS_MIGRATIONS_DIR (default db/migrations) to run against another set of migrations,
// RLS_ROLE_PREFIX (default rlsverify_) to name the roles and database it creates.
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import pg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';

const TABLES = [
    'blogs',
    'comments',
    'jokes',
    'rate_limit_buckets',
    'jokes_top10_rank_backup_0002',
    'blogs_featured_slot_backup_0004',
];

const adminUrl = process.env.RLS_ADMIN_URL;
if (!adminUrl) {
    console.error('Set RLS_ADMIN_URL to an admin connection URL (role with CREATEROLE and CREATEDB).');
    process.exit(2);
}
// This script creates and drops a database and two roles, so refuse any non-loopback server unless told otherwise.
const adminHost = new URL(adminUrl).hostname.replace(/^\[|\]$/g, '');
if (!['localhost', '127.0.0.1', '::1'].includes(adminHost) && process.env.RLS_ALLOW_REMOTE !== '1') {
    console.error('Refusing to run: RLS_ADMIN_URL does not point at localhost, 127.0.0.1 or ::1. This script creates and drops a database and roles. Set RLS_ALLOW_REMOTE=1 only for a disposable non-production server.');
    process.exit(2);
}
const migrationsFolder = path.resolve(process.env.RLS_MIGRATIONS_DIR || 'db/migrations');
const prefix = (process.env.RLS_ROLE_PREFIX || 'rlsverify_').replace(/[^a-z0-9_]/gi, '');
const suffix = randomBytes(4).toString('hex');
const dbName = `${prefix}${suffix}`;
const ownerRole = `${prefix}owner_${suffix}`;
const readerRole = `${prefix}reader_${suffix}`;
const ownerPassword = randomBytes(16).toString('hex');
const readerPassword = randomBytes(16).toString('hex');

function urlFor({ user, password, database }) {
    const u = new URL(adminUrl);
    u.username = user;
    u.password = password;
    u.pathname = `/${database}`;
    return u.toString();
}

const failures = [];
function check(ok, label) {
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
    if (!ok) failures.push(label);
}
const q = (name) => `"${name}"`;
const lit = (v) => `'${v}'`;

async function rejected(client, sql) {
    try {
        await client.query(sql);
        return { ok: false, message: 'statement succeeded' };
    } catch (error) {
        return { ok: false, code: error.code, message: error.message };
    }
}

// Two rows per table so the owner can insert, update and delete one of them.
// Set after the first blog is seeded: a literal id, because the reader cannot select blogs to look one up.
let seedBlogId = 0;
const SEED = {
    blogs: (n) => `INSERT INTO public.blogs (title, description, content, slug) VALUES ('t${n}', 'd', 'c', 'rls-${n}')`,
    comments: (n) => `INSERT INTO public.comments (blog_id, name, body) VALUES (${seedBlogId}, 'n${n}', 'b')`,
    jokes: (n) => `INSERT INTO public.jokes (setup, punchline) VALUES ('s${n}', 'p')`,
    rate_limit_buckets: (n) => `INSERT INTO public.rate_limit_buckets (key, window_started_at, request_count, expires_at) VALUES ('rls-${n}', now(), 1, now() + interval '1 hour')`,
    jokes_top10_rank_backup_0002: (n) => `INSERT INTO public.jokes_top10_rank_backup_0002 (id, top10_rank, reason) VALUES (${n}, ${n}, 'rls')`,
    blogs_featured_slot_backup_0004: (n) => `INSERT INTO public.blogs_featured_slot_backup_0004 (id, featured_slot, reason) VALUES (${n}, 'featured-main', 'rls')`,
};
const UPDATE = {
    blogs: "UPDATE public.blogs SET title = 'changed' WHERE slug = 'rls-1'",
    comments: "UPDATE public.comments SET body = 'changed' WHERE name = 'n1'",
    jokes: "UPDATE public.jokes SET punchline = 'changed' WHERE setup = 's1'",
    rate_limit_buckets: "UPDATE public.rate_limit_buckets SET request_count = 2 WHERE key = 'rls-1'",
    jokes_top10_rank_backup_0002: "UPDATE public.jokes_top10_rank_backup_0002 SET reason = 'changed' WHERE id = 1",
    blogs_featured_slot_backup_0004: "UPDATE public.blogs_featured_slot_backup_0004 SET reason = 'changed' WHERE id = 1",
};
const DELETE = {
    blogs: "DELETE FROM public.blogs WHERE slug = 'rls-2'",
    comments: "DELETE FROM public.comments WHERE name = 'n2'",
    jokes: "DELETE FROM public.jokes WHERE setup = 's2'",
    rate_limit_buckets: "DELETE FROM public.rate_limit_buckets WHERE key = 'rls-2'",
    jokes_top10_rank_backup_0002: 'DELETE FROM public.jokes_top10_rank_backup_0002 WHERE id = 2',
    blogs_featured_slot_backup_0004: 'DELETE FROM public.blogs_featured_slot_backup_0004 WHERE id = 2',
};

const admin = new pg.Client({ connectionString: adminUrl });
let ownerPool;
let reader;
let created = { db: false, owner: false, reader: false };
try {
    await admin.connect();
    await admin.query(`CREATE ROLE ${q(ownerRole)} LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE PASSWORD ${lit(ownerPassword)}`);
    created.owner = true;
    await admin.query(`CREATE ROLE ${q(readerRole)} LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE PASSWORD ${lit(readerPassword)}`);
    created.reader = true;
    await admin.query(`CREATE DATABASE ${q(dbName)} OWNER ${q(ownerRole)}`);
    created.db = true;

    ownerPool = new pg.Pool({ connectionString: urlFor({ user: ownerRole, password: ownerPassword, database: dbName }) });
    await migrate(drizzle(ownerPool), { migrationsFolder });

    // Seed as the owner (an owner is exempt from row level security unless FORCE is set).
    for (const table of TABLES) {
        if (table === 'comments') seedBlogId = (await ownerPool.query('SELECT min(id)::int AS id FROM public.blogs')).rows[0].id;
        await ownerPool.query(SEED[table](1));
        await ownerPool.query(SEED[table](2));
    }
    // The reader owns nothing: schema usage, SELECT and INSERT on the tables, sequence usage so INSERT reaches the policy check.
    await ownerPool.query(`GRANT USAGE ON SCHEMA public TO ${q(readerRole)}`);
    await ownerPool.query(`GRANT SELECT, INSERT ON ${TABLES.map((t) => `public.${q(t)}`).join(', ')} TO ${q(readerRole)}`);
    await ownerPool.query(`GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO ${q(readerRole)}`);

    const roleFlags = await ownerPool.query(
        'SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = ANY($1)',
        [[ownerRole, readerRole]],
    );
    check(roleFlags.rows.length === 2 && roleFlags.rows.every((r) => !r.rolsuper && !r.rolbypassrls), 'test roles are NOSUPERUSER NOBYPASSRLS');

    // (a) flags
    const flags = await ownerPool.query(
        "SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = ANY($1)",
        [TABLES],
    );
    const byName = Object.fromEntries(flags.rows.map((r) => [r.relname, r]));
    for (const table of TABLES) {
        const r = byName[table];
        check(Boolean(r) && r.relrowsecurity === true && r.relforcerowsecurity === false, `(a) ${table}: relrowsecurity true, relforcerowsecurity false`);
    }

    // (b) owner can read and write everything
    for (const table of TABLES) {
        const { rows } = await ownerPool.query(`SELECT count(*)::int AS n FROM public.${q(table)}`);
        check(rows[0].n === 2, `(b) owner SELECT ${table}: ${rows[0].n} rows (expected 2)`);
        const ins = await ownerPool.query(SEED[table](3));
        const upd = await ownerPool.query(UPDATE[table]);
        const del = await ownerPool.query(DELETE[table]);
        check(ins.rowCount === 1 && upd.rowCount === 1 && del.rowCount === 1, `(b) owner INSERT/UPDATE/DELETE ${table}`);
    }

    // (c) reader sees nothing and cannot insert
    reader = new pg.Client({ connectionString: urlFor({ user: readerRole, password: readerPassword, database: dbName }) });
    await reader.connect();
    for (const table of TABLES) {
        const { rows } = await reader.query(`SELECT count(*)::int AS n FROM public.${q(table)}`);
        check(rows[0].n === 0, `(c) reader SELECT ${table}: ${rows[0].n} rows (expected 0)`);
        const result = await rejected(reader, SEED[table](9));
        check(result.code === '42501' && /row-level security/i.test(result.message), `(c) reader INSERT ${table} rejected: ${result.message}`);
    }

    // (d) no policies
    const policies = await ownerPool.query('SELECT tablename, policyname FROM pg_policies WHERE schemaname = $1 AND tablename = ANY($2)', ['public', TABLES]);
    check(policies.rows.length === 0, `(d) pg_policies rows for these tables: ${policies.rows.length} (expected 0)`);
} catch (error) {
    failures.push(`unexpected error: ${error.message}`);
    console.error(`ERROR ${error.message}`);
} finally {
    if (reader) await reader.end().catch(() => {});
    if (ownerPool) await ownerPool.end().catch(() => {});
    try {
        if (created.db) await admin.query(`DROP DATABASE IF EXISTS ${q(dbName)} WITH (FORCE)`);
        if (created.reader) await admin.query(`DROP ROLE IF EXISTS ${q(readerRole)}`);
        if (created.owner) await admin.query(`DROP ROLE IF EXISTS ${q(ownerRole)}`);
    } catch (error) {
        console.error(`Cleanup failed, remove ${dbName}, ${ownerRole}, ${readerRole} by hand: ${error.message}`);
        failures.push('cleanup failed');
    }
    await admin.end().catch(() => {});
}

if (failures.length > 0) {
    console.error(`\n${failures.length} check(s) failed`);
    process.exit(1);
}
console.log('\nRow level security verified');
