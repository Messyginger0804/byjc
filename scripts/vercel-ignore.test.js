// Runs vercel-ignore.sh in a throwaway repository. Vercel reads its exit code: 0 skips the deployment, 1 builds it.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const SCRIPT = path.join(import.meta.dirname, 'vercel-ignore.sh');
const BUILD = 1;
const SKIP = 0;
let repo;

// Nothing of the caller's git setup (a hook exports GIT_DIR, for example) may reach the test repository.
const baseEnv = {
  PATH: process.env.PATH, HOME: '/nonexistent', GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com',
};
const git = (...args) => {
  const { status, stdout, stderr } = spawnSync('git', args, { cwd: repo, env: baseEnv, encoding: 'utf8' });
  if (status !== 0) throw new Error(stderr);
  return stdout.trim();
};
const write = (file, text = `${Math.random()}\n`) => {
  mkdirSync(path.join(repo, path.dirname(file)), { recursive: true });
  writeFileSync(path.join(repo, file), text);
};
const commit = (...files) => {
  files.forEach((file) => write(file));
  git('add', '-A');
  git('commit', '-q', '--allow-empty', '-m', 'change');
  return git('rev-parse', 'HEAD');
};
const decide = (previous, env = {}) => {
  const { status } = spawnSync('sh', [SCRIPT], {
    cwd: repo,
    env: { ...baseEnv, VERCEL_ENV: 'production', ...(previous === undefined ? {} : { VERCEL_GIT_PREVIOUS_SHA: previous }), ...env },
  });
  return status;
};

beforeEach(() => {
  repo = mkdtempSync(path.join(tmpdir(), 'vercel-ignore-'));
  git('init', '-q', '-b', 'main');
  write('src/a.js', 'one\ntwo\nthree\n');
});
afterEach(() => rmSync(repo, { recursive: true, force: true }));

describe('vercel-ignore.sh', () => {
  it.each([
    'docs/api.md', 'docs/img/a.png', 'README.md', 'memory-bank/a.md', '.github/workflows/ci.yml', '.husky/pre-push', 'e2e/a.spec.js',
    'scripts/perf/run.mjs', 'tools/lighthouse/package-lock.json', 'scripts/budgets/limits/w1.json', 'scripts/a.test.js', 'src/lib/a.test.js', 'src/components/A/A.test.jsx',
  ])('skips a production deployment that only changes %s', (file) => {
    const previous = commit();
    commit(file);
    expect(decide(previous)).toBe(SKIP);
  });

  it.each([
    'src/a.js', 'src/app/fonts/README.md', 'public/a.md', 'public/a.test.js', 'db/schema.js', 'package.json', 'next.config.js', 'vercel.json',
    'scripts/run-migration.js', 'tools/other/a.js', 'docs.js', 'src/docs/a.js', 'src/e2e/a.js', 'src/testing.js', 'odd\nname.md', 'src/ü.js',
  ])('builds when %j changes, also next to a documentation change', (file) => {
    const previous = commit();
    commit(file, 'docs/api.md');
    expect(decide(previous)).toBe(BUILD);
  });

  it('counts every commit since the last deployment', () => {
    const previous = commit();
    commit('src/a.js');
    commit('docs/api.md');
    expect(decide(previous)).toBe(BUILD);
  });

  it('builds when a source file is deleted, or moved into a skipped folder', () => {
    const previous = commit();
    mkdirSync(path.join(repo, 'docs'));
    renameSync(path.join(repo, 'src/a.js'), path.join(repo, 'docs/a.js'));
    const moved = commit();
    expect(git('diff', '--name-status', '-M', previous, moved)).toMatch(/^R100/);
    expect(decide(previous)).toBe(BUILD);

    write('src/b.js');
    const before = commit();
    rmSync(path.join(repo, 'src/b.js'));
    commit('docs/api.md');
    expect(decide(before)).toBe(BUILD);
  });

  it('builds previews, and anything that does not say it is production', () => {
    const previous = commit();
    commit('docs/api.md');
    for (const env of ['preview', 'development', '']) expect(decide(previous, { VERCEL_ENV: env })).toBe(BUILD);
  });

  it('builds when the previous commit is not given, not known, or not a commit', () => {
    const previous = commit();
    commit('docs/api.md');
    for (const sha of [undefined, '', '0'.repeat(40), 'f'.repeat(40), '--help', previous.slice(0, 7).replace(/./g, 'z')]) expect(decide(sha)).toBe(BUILD);
  });

  it('builds when the previous commit is outside a shallow clone', () => {
    const previous = commit();
    commit('docs/one.md');
    commit('docs/two.md');
    const full = repo;
    repo = mkdtempSync(path.join(tmpdir(), 'vercel-ignore-shallow-'));
    try {
      git('clone', '-q', '--depth', '1', `file://${full}`, '.');
      expect(decide(previous)).toBe(BUILD);
    } finally {
      rmSync(repo, { recursive: true, force: true });
      repo = full;
    }
  });

  it('builds the same commit again, and an empty commit', () => {
    const previous = commit();
    expect(decide(previous)).toBe(BUILD);
    commit();
    expect(decide(previous)).toBe(BUILD);
  });

  it('builds a documentation change when FORCE_BUILD=1', () => {
    const previous = commit();
    commit('docs/api.md');
    expect(decide(previous, { FORCE_BUILD: '1' })).toBe(BUILD);
  });

  it('builds when git fails', () => {
    const previous = commit();
    commit('docs/api.md');
    rmSync(path.join(repo, '.git'), { recursive: true });
    expect(decide(previous)).toBe(BUILD);
  });

  it('is what vercel.json runs', () => {
    const { ignoreCommand } = JSON.parse(readFileSync(path.join(import.meta.dirname, '../vercel.json'), 'utf8'));
    expect(ignoreCommand).toBe('sh scripts/vercel-ignore.sh');
  });
});
