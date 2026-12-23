# Database and migrations

## Where things live
- Schema: `db/schema.js` (Drizzle ORM `drizzle-orm` ^0.45.2, PostgreSQL dialect).
- Config: `drizzle.config.js` (schema `./db/schema.js`, output `./db/migrations`). `drizzle-kit generate` loads without credentials; every other drizzle-kit command needs a database URL.
- Migrations: numbered SQL files in `db/migrations/`, journal at `db/migrations/meta/_journal.json`, snapshots `0000`, `0002`, `0005`, `0006`, `0007` in `db/migrations/meta/`.
- Legacy-shaped test data: `db/fixtures/legacy-shaped.sql`, used by `scripts/verify-legacy-migration.mjs`.

## Making a schema change
1. Edit `db/schema.js`.
2. `npm run db:generate` (`drizzle-kit generate`) writes a new SQL file and snapshot.
3. Review the SQL. Some migrations are hand-written (`0001`, `0003`, `0004`); `0005` is a no-op that only records a snapshot after a hand-written repair, so later generation does not re-propose the change.
4. `npm run db:migrate` against a local database, then commit the SQL, snapshot and journal together.

`npm run db:studio` also exists (`drizzle-kit studio`). There is no `db:push` script; schema changes go through migrations.

## How migrations are applied
- `npm run db:migrate` runs `scripts/run-migration.js`: it builds a `pg` pool from `getDatabaseConfig()` and calls the Drizzle migrator on `./db/migrations`.
- Migrations are applied by running that script; nothing in `package.json` or the `Dockerfile` runs them on build or start (`build` is `next build`, the production stage runs `node server.js`). `README.md` "Deployment Notes" says to migrate before promoting a deployment that has new migrations.
- `npm run db:migrate:prod` runs the same script after `scripts/with-prod-db.js`, which copies `PROD_DATABASE_URL` (from `.env.local`) into `DATABASE_URL` and `POSTGRES_URL` and throws if it is unset.
- Take a database backup before any deliberate migration of a deployed database, treat every deployed environment as holding real data, and never run migrations, seed scripts or destructive one-off scripts against one as a test; use the local database.
- CI (`.github/workflows/ci.yml`, job `browser-smoke`) applies all migrations to a disposable PostgreSQL 17, then runs `scripts/verify-legacy-migration.mjs` against a second database, `legacy_replay`. Unit tests and the build are a separate job (`test`).

## Journal ordering rule
Each new migration's journal `when` must be strictly greater than the previous entry's (maintainer note). The journal's `0001_add_updated_at_trigger` entry has an earlier `when` than `0000_friendly_jack_flag`, so file order alone is not a safe guide: read the last entry of `db/migrations/meta/_journal.json` and exceed its `when`.

## Row level security (migration 0007)
- `0007_enable_row_level_security.sql` runs `ENABLE ROW LEVEL SECURITY` on six `public` tables: `blogs`, `comments`, `jokes`, `rate_limit_buckets` (declared with `.enableRLS()` in `db/schema.js`, so `npm run db:generate` has nothing to add) and the audit tables `jokes_top10_rank_backup_0002` and `blogs_featured_slot_backup_0004` (created by 0002 and 0004, not in `db/schema.js`; hand-appended with `IF EXISTS`).
- It adds no policy and no `FORCE` on purpose. With RLS on and no policy, Supabase's REST roles `anon` and `authenticated` read and write nothing. Roles that own the tables, or have `BYPASSRLS` (the Supabase `postgres` role does), are unaffected. Any role that has neither would read zero rows.
- Rule: apply it only if the role the app connects as owns all six tables, has BYPASSRLS or is a superuser (`rolsuper`). Otherwise the site would read nothing.
- Local proof: `scripts/verify-rls.mjs` creates a fresh database, an owner role and a reader role (both NOSUPERUSER NOBYPASSRLS, because a superuser ignores RLS), applies the migrations as the owner, and asserts flags, owner access, reader sees zero rows and cannot insert, and no policies. Run it with `RLS_ADMIN_URL=postgresql://<admin>:<pw>@127.0.0.1:<port>/postgres node scripts/verify-rls.mjs` (the admin connection must be a superuser, or have CREATEROLE and CREATEDB plus membership in the role it creates, because a plain CREATEROLE + CREATEDB role can fail at `CREATE DATABASE ... OWNER`). It refuses any host other than localhost, 127.0.0.1 or ::1 unless `RLS_ALLOW_REMOTE=1` is set. Its guard checks the host name only, so never run it through a tunnel or port-forward to a remote database: it creates roles and drops databases. It removes what it creates. `RLS_MIGRATIONS_DIR` points it at another migrations folder; `RLS_ROLE_PREFIX` names the roles. It is not wired into CI.
- The Drizzle migrator runs all pending migrations in one transaction and treats a migration as pending when its journal `when` is greater than the newest applied row's `created_at` (`node_modules/drizzle-orm/pg-core/dialect.js`, `migrate`). A new entry whose `when` is not the largest would be skipped on a database that already applied a later one.

### Before applying to production
Run these in the Supabase SQL editor (runs as `postgres`), then run the same checks through the connection string the app uses, as the role the app connects as. Apply only if the result says the app role owns every existing table of the six, has `rolbypassrls = true` or has `rolsuper = true`.

```sql
-- 1. Which role is this, and can it bypass RLS?
SELECT current_user, session_user;
SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user;

-- 2. Which of the six tables exist, who owns them, current RLS state
SELECT c.relname, pg_get_userbyid(c.relowner) AS owner,
       c.relowner = (SELECT oid FROM pg_roles WHERE rolname = current_user) AS owned_by_current_user,
       c.relrowsecurity, c.relforcerowsecurity
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind = 'r'
  AND c.relname IN ('blogs', 'comments', 'jokes', 'rate_limit_buckets',
                    'jokes_top10_rank_backup_0002', 'blogs_featured_slot_backup_0004')
ORDER BY c.relname;

-- 3. Existing policies on public tables
SELECT schemaname, tablename, policyname, roles, cmd FROM pg_policies WHERE schemaname = 'public';

-- 4. Table privileges granted to Supabase's REST roles
SELECT grantee, table_name, privilege_type
FROM information_schema.role_table_grants
WHERE table_schema = 'public' AND grantee IN ('anon', 'authenticated')
ORDER BY table_name, grantee, privilege_type;

-- 5. Newest entry the migrator has recorded (it creates the table, so on a database that has never been migrated it errors)
SELECT created_at FROM drizzle.__drizzle_migrations ORDER BY created_at DESC LIMIT 1;
```

Missing audit tables in query 2 are fine (the migration uses `IF EXISTS` for them). Take a `pg_dump` backup before `npm run db:migrate:prod`.

Query 5 reads the migrator's own bookkeeping (schema `drizzle`, table `__drizzle_migrations`, the migrator's defaults; `created_at` is a bigint; `node_modules/drizzle-orm/pg-core/dialect.js`, `migrate`). The number it returns must be lower than the `when` of 0007 in `db/migrations/meta/_journal.json` (1796745469825 at the time of writing; read it from the file). If it is equal or higher, the migrator skips 0007 and reports success without an error.

### Undoing it
Use this if, right after applying, the site reads nothing or writes fail with error 42501 (insufficient privilege). Run these six statements as the table owner or a superuser:

```sql
ALTER TABLE public."blogs" DISABLE ROW LEVEL SECURITY;
ALTER TABLE public."comments" DISABLE ROW LEVEL SECURITY;
ALTER TABLE public."jokes" DISABLE ROW LEVEL SECURITY;
ALTER TABLE public."rate_limit_buckets" DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public."jokes_top10_rank_backup_0002" DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public."blogs_featured_slot_backup_0004" DISABLE ROW LEVEL SECURITY;
```

It takes effect immediately and needs no deploy. The migrator still records 0007 as applied afterwards, so to turn RLS back on later, run the six `ENABLE ROW LEVEL SECURITY` statements from `db/migrations/0007_enable_row_level_security.sql` by hand; do not rerun the migrator.


## Connection setup (`src/lib/databaseConfig.js`)
- URL comes from `POSTGRES_URL` first, then `DATABASE_URL`; one must be set or it throws. Setting `POSTGRES_URL` to empty makes `DATABASE_URL` win (compose does this).
- Local hosts (`localhost`, `127.0.0.1`, `::1`, `db`) default to no TLS. Remote hosts always verify certificates; `sslmode=disable` or `no-verify` is rejected. Custom CA: `DATABASE_CA_CERT`, `DATABASE_CA_CERT_PATH` or `PGSSLROOTCERT`; `src/lib/supabaseCa.js` holds a bundled root CA certificate that `databaseConfig.js` uses for hosts under that certificate's domain when no CA is configured.
- `src/lib/db.js` creates the shared `pg` pool (max 10, 10 s statement timeout). It tolerates no URL at import time so `next build` works without a database.

## Local development database
`docker-compose.yml` defines `db` (PostgreSQL 16 Alpine, published on 127.0.0.1, port from `DB_PORT`, default 5432) and `app`, whose startup command runs `npm run db:migrate` then `npm run dev`. `npm run dev:local` starts only `db`, migrates, and runs `next dev -p 3002` on the host. The database variables are listed in `dev-scripts.md`; setup steps are in its "Local setup" section.

## Other notes
- Deployment-specific guidance is in `README.md` "Deployment Notes".
