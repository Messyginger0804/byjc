// The production server for the browser tests: built without a database, then run from the standalone output
// the way the Dockerfile runs it, so render modes, caching and status codes are the real ones.
//   node scripts/e2e-server.mjs              build, then serve
//   node scripts/e2e-server.mjs --build      build only
//   E2E_SKIP_BUILD=1 node scripts/e2e-server.mjs    serve the build that --build made
// Serves on 127.0.0.1:$PLAYWRIGHT_PORT (default 4173); visit it as http://localhost:<port>.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import bcrypt from 'bcryptjs';
import { ADMIN_LOGIN_VALUE } from '../e2e/fixtures/data.mjs';
import { assertLocalDatabase, REPO_ROOT } from './perf/lib/safety.mjs';
import { assembleServer, HOST, isPortOpen } from './perf/lib/server.mjs';

const port = Number(process.env.PLAYWRIGHT_PORT || 4173);
// The build writes this origin into the header links, so the tests have to visit it for client navigation.
const origin = `http://localhost:${port}`;
const marker = path.join(REPO_ROOT, '.next/e2e-build.json');

function baseEnv() {
  const env = {
    ...process.env,
    POSTGRES_URL: '',
    NODE_ENV: 'production',
    NEXT_TELEMETRY_DISABLED: '1',
    NEXT_PUBLIC_PROD_URL: origin,
    NEXT_PUBLIC_SITE_URL: origin,
  };
  // Either would switch the app to its behaviour on Vercel.
  delete env.VERCEL;
  delete env.VERCEL_ENV;
  return env;
}

function build() {
  // Data cached by an earlier build of this checkout would be prerendered into the pages.
  rmSync(path.join(REPO_ROOT, '.next/cache/fetch-cache'), { recursive: true, force: true });
  const { status } = spawnSync('npm', ['run', 'build'], {
    cwd: REPO_ROOT,
    // Port 9 is closed: the build may not depend on a database.
    env: { ...baseEnv(), DATABASE_URL: 'postgresql://byjc:byjc@127.0.0.1:9/byjc' },
    stdio: 'inherit',
  });
  if (status !== 0) process.exit(status ?? 1);
  writeFileSync(marker, JSON.stringify({ origin }));
}

const databaseUrl = () => process.env.DATABASE_URL || 'postgresql://byjc:byjc_dev@127.0.0.1:5432/byjc';

async function serve() {
  // The tests visit `localhost`, which may also mean ::1: another program there would get their requests.
  if (await isPortOpen(port) || await isPortOpen(port, '::1')) throw new Error(`Port ${port} is already in use.`);
  // A later `next build` empties .next, so the marker also proves nothing else was built since.
  const built = existsSync(marker) ? JSON.parse(readFileSync(marker, 'utf8')).origin : null;
  if (built !== origin) throw new Error(`No test build for ${origin}. Run: node scripts/e2e-server.mjs --build`);

  const env = {
    ...baseEnv(),
    DATABASE_URL: databaseUrl(),
    // Without a trusted proxy, login and comments answer 503 in production.
    TRUSTED_PROXY_PLATFORM: 'none',
    // By default an idle connection is closed after 5 seconds, sometimes just as a test sends its next request on it.
    KEEP_ALIVE_TIMEOUT: '120000',
    ADMIN_JWT_SECRET: process.env.ADMIN_JWT_SECRET || randomBytes(32).toString('hex'),
    BLOG_API_SECRET: process.env.BLOG_API_SECRET || randomBytes(32).toString('hex'),
    ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || bcrypt.hashSync(ADMIN_LOGIN_VALUE, 4),
    PORT: String(port),
    HOSTNAME: HOST,
  };

  const files = await assembleServer(REPO_ROOT);
  const child = spawn(process.execPath, ['server.js'], { cwd: files.app, env, stdio: 'inherit' });
  process.on('exit', () => child.kill('SIGKILL'));
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => child.kill('SIGTERM'));
  child.on('exit', async (code) => {
    await files.remove();
    process.exit(code ?? 0);
  });
}

const { values: flags } = parseArgs({ options: { build: { type: 'boolean', default: false } } });
if (flags.build) {
  build();
} else {
  // Before the build, so a wrong address is refused at once. Only a local database is ever served from.
  assertLocalDatabase({ DATABASE_URL: databaseUrl() });
  if (!process.env.E2E_SKIP_BUILD) build();
  await serve();
}
