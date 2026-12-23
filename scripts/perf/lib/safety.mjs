// Every perf command resolves its database through this file, so none of them can reach a real one.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertSafeTarget } from '../../../e2e/fixtures/seed.mjs';

export const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url));

/** Returns the pg config for a loopback database, or throws. Reuses the browser-test seed's rules. */
export function assertLocalDatabase(env) {
  return assertSafeTarget(env);
}

/** Minimal .env reader: KEY=value lines, optional quotes, and \$ unescaped the way Next.js reads it. */
export function parseEnvFile(text) {
  const values = {};
  for (const line of text.split('\n')) {
    const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match) continue;
    const value = match[2].replace(/^(["'])(.*)\1$/, '$2');
    values[match[1]] = value.replaceAll('\\$', '$');
  }
  return values;
}

/**
 * Environment for the build and the server: .env.local of this checkout, overridden by DATABASE_URL and
 * POSTGRES_URL from the shell. Nothing else is inherited, so a run does not depend on the caller's shell.
 */
export function loadBenchEnv(shell = process.env, root = REPO_ROOT) {
  const file = path.join(root, '.env.local');
  const fromFile = existsSync(file) ? parseEnvFile(readFileSync(file, 'utf8')) : {};
  const env = {
    ...fromFile,
    DATABASE_URL: shell.DATABASE_URL || fromFile.DATABASE_URL,
    POSTGRES_URL: shell.POSTGRES_URL || fromFile.POSTGRES_URL || '',
    PATH: shell.PATH,
    HOME: shell.HOME,
    ...(shell.TMPDIR ? { TMPDIR: shell.TMPDIR } : {}),
    NODE_ENV: 'production',
    NEXT_TELEMETRY_DISABLED: '1',
  };
  assertLocalDatabase(env);
  return env;
}
