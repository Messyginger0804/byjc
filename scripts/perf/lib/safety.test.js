import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { assertSafeTarget } from '../../../e2e/fixtures/seed.mjs';
import { seed } from '../seed.mjs';
import { assertLocalDatabase, loadBenchEnv, parseEnvFile } from './safety.mjs';

const LOCAL = 'postgresql://user:pass@127.0.0.1:55610/bench';

describe('assertLocalDatabase', () => {
  it('accepts a loopback database', () => {
    expect(assertLocalDatabase({ DATABASE_URL: LOCAL, POSTGRES_URL: '' }).ssl).toBe(false);
  });

  it.each([
    ['a remote host', { DATABASE_URL: 'postgresql://user:pass@db.example.com:5432/app' }, /not local/],
    ['a remote host hidden in the query string', { DATABASE_URL: `${LOCAL}?host=db.example.com` }, /"host" query parameter/],
    ['a set POSTGRES_URL', { DATABASE_URL: LOCAL, POSTGRES_URL: LOCAL }, /POSTGRES_URL is set/],
    ['no database at all', {}, /DATABASE_URL is not set/],
  ])('rejects %s', (_name, env, message) => {
    expect(() => assertLocalDatabase(env)).toThrow(message);
  });
});

// The browser-test seed has no test directory of its own; the harness rule above is built on this one.
describe('assertSafeTarget', () => {
  it.each(['localhost', '127.0.0.1', '[::1]'])('accepts %s', (host) => {
    expect(assertSafeTarget({ DATABASE_URL: `postgresql://user:pass@${host}:5432/app` }).ssl).toBe(false);
  });

  it.each([
    ['a remote host in the query string', `${LOCAL}?host=db.example.com`, /"host" query parameter/],
    ['a percent-encoded parameter name', `${LOCAL}?h%6Fst=db.example.com`, /"host" query parameter/],
    ['a second host parameter', `${LOCAL}?host=localhost&host=db.example.com`, /"host" query parameter/],
    ['a socket directory in the query string', `${LOCAL}?host=/var/run/postgresql`, /"host" query parameter/],
    ['a remote address in hostaddr', `${LOCAL}?hostaddr=203.0.113.5`, /"hostaddr" query parameter/],
    ['a percent-encoded socket path as the host', 'postgresql://user:pass@%2Fvar%2Frun%2Fpostgresql/app', /not local/],
    ['several hosts', 'postgresql://user:pass@localhost,db.example.com/app', /not local/],
    ['several hosts with ports', 'postgresql://user:pass@localhost:5432,db.example.com:5432/app', /Invalid URL/],
    ['no host', 'postgresql:///app', /not local/],
  ])('rejects %s', (_name, url, message) => {
    expect(() => assertSafeTarget({ DATABASE_URL: url })).toThrow(message);
  });
});

describe('seed', () => {
  it('refuses a non-loopback host before connecting', async () => {
    await expect(seed({ DATABASE_URL: 'postgresql://user:pass@db.example.com:5432/app' }, { reset: true }))
      .rejects.toThrow('Refusing to seed: database host "db.example.com" is not local.');
  });
});

describe('loadBenchEnv', () => {
  let root;
  beforeEach(() => { root = mkdtempSync(path.join(tmpdir(), 'perf-env-')); });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('refuses an .env.local that names a hosted database', () => {
    writeFileSync(path.join(root, '.env.local'), 'POSTGRES_URL="postgresql://user:pass@db.example.com/app"\n');
    expect(() => loadBenchEnv({ DATABASE_URL: LOCAL }, root)).toThrow(/POSTGRES_URL is set/);
  });

  it('passes on file values and leaves unrelated shell variables out', () => {
    writeFileSync(path.join(root, '.env.local'), `DATABASE_URL=${LOCAL}\nPOSTGRES_URL=\nADMIN_JWT_SECRET=abc\n`);
    const env = loadBenchEnv({ PATH: '/bin', VERCEL: '1' }, root);
    expect(env).toMatchObject({ DATABASE_URL: LOCAL, POSTGRES_URL: '', ADMIN_JWT_SECRET: 'abc', NODE_ENV: 'production' });
    expect(env.VERCEL).toBeUndefined();
  });
});

describe('parseEnvFile', () => {
  it('strips quotes and unescapes dollar signs', () => {
    expect(parseEnvFile('# note\nA="x y"\nexport B=\\$2b\\$10\nC=\n')).toEqual({ A: 'x y', B: '$2b$10', C: '' });
  });
});
