// The workflows cannot be run here, so these tests read them and check what must hold.
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import matter from 'gray-matter';

const DIR = new URL('../.github/workflows/', import.meta.url);
const files = readdirSync(DIR).filter((name) => /\.ya?ml$/.test(name));
const text = Object.fromEntries(files.map((name) => [name, readFileSync(new URL(name, DIR), 'utf8')]));
// gray-matter is a declared devDependency that parses YAML; the whole file is handed to it as front matter.
const load = (name) => matter(`---\n${text[name] ?? '{}'}\n---\n`).data;
const stepsOf = (workflow) => Object.values(workflow.jobs ?? {}).flatMap((job) => job.steps.map((step) => ({ job, step })));
const allSteps = () => files.flatMap((name) => stepsOf(load(name)));
const findStep = (workflow, pattern) => stepsOf(workflow).filter(({ step }) => pattern.test(step.run ?? ''));
const expression = (body) => '${{ ' + body + ' }}';
// The workflows refer to these secrets by name; no value is held here.
const LHCI_APP = 'LHCI_GITHUB_APP_TOKEN';
const BYPASS_NAME = 'VERCEL_AUTOMATION_BYPASS_SECRET';
const STAND_IN = 'stand-in';
const UNSET = '';

describe('ci.yml: every check still fails the run', () => {
  const ci = load('ci.yml');

  it.each([
    ['audit', /^npm audit --omit=dev --audit-level=high$/],
    ['lint', /^npm run lint$/],
    ['tests with coverage', /^npm run test:coverage$/],
    ['build', /^npm run build$/],
    // No file is named, so every file in scripts/budgets/limits/ is checked.
    ['budgets', /^node scripts\/budgets\/run\.mjs$/],
    ['migrations', /^npm run db:migrate$/],
    // Anchored at both ends: nothing may follow the replay, or run before it, to hide its exit status.
    ['legacy replay', /^psql "[^"\n]+" -c 'CREATE DATABASE legacy_replay'\nnode scripts\/verify-legacy-migration\.mjs\n?$/],
    ['seed', /^node e2e\/fixtures\/seed\.mjs$/],
    ['browser tests', /^npm run test:browser$/],
  ])('%s runs and cannot be skipped or ignored', (_name, pattern) => {
    const matches = findStep(ci, pattern);
    expect(matches.length).toBeGreaterThan(0);
    for (const { job, step } of matches) {
      expect(step.if).toBeUndefined();
      expect(job.if).toBeUndefined();
      expect(step['continue-on-error']).toBeUndefined();
      expect(job['continue-on-error']).toBeUndefined();
      // Another shell could swallow the exit status.
      expect(step.shell).toBeUndefined();
      expect(job.defaults).toBeUndefined();
      expect(ci.defaults).toBeUndefined();
      expect(step.run).not.toMatch(/\|\|/);
    }
  });

  it('runs on pushes to main and pull requests to main', () => {
    expect(ci.on).toEqual({ push: { branches: ['main'] }, pull_request: { branches: ['main'] } });
    expect(ci.permissions).toEqual({ contents: 'read' });
    for (const job of Object.values(ci.jobs)) expect(job.permissions).toBeUndefined();
  });

  // PLAYWRIGHT_BASE_URL would test another server and E2E_SKIP_BUILD an older build.
  it('gives the browser tests the job database and nothing that changes what they test', () => {
    expect(ci.env).toBeUndefined();
    expect(Object.keys(ci.jobs['browser-smoke'].env).sort()).toEqual(['DATABASE_URL', 'POSTGRES_URL']);
    const [{ step }] = findStep(ci, /^npm run test:browser$/);
    expect(step.env).toBeUndefined();
  });

  it('replays the legacy data in its own database', () => {
    const [{ step }] = findStep(ci, /verify-legacy-migration/);
    expect(step.env.DATABASE_URL).toBe('postgresql://byjc@127.0.0.1:5432/legacy_replay');
  });
});

describe('ci.yml: time and fidelity', () => {
  const ci = load('ci.yml');

  it('cancels superseded pull request runs only, and gives every main commit its own group', () => {
    expect(ci.concurrency).toEqual({
      group: "ci-${{ github.event_name == 'pull_request' && github.ref || github.sha }}",
      'cancel-in-progress': "${{ github.event_name == 'pull_request' }}",
    });
  });

  it('applies and replays migrations in the browser job, before the tests', () => {
    expect(Object.keys(ci.jobs)).toEqual(['test', 'browser-smoke']);
    const runs = ci.jobs['browser-smoke'].steps.map((step) => step.run ?? '');
    const order = [/^npm run db:migrate$/, /verify-legacy-migration/, /seed\.mjs/, /test:browser/]
      .map((pattern) => runs.findIndex((run) => pattern.test(run)));
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it('checks the budgets on the build the test job has just made', () => {
    const runs = ci.jobs.test.steps.map((step) => step.run ?? '');
    expect(runs.indexOf('node scripts/budgets/run.mjs')).toBe(runs.indexOf('npm run build') + 1);
  });

  // A service container takes no command, so the module is set and the container restarted.
  it('loads pg_stat_statements before the database is used, for browser specs that count statements', () => {
    const { steps } = ci.jobs['browser-smoke'];
    const load = steps.findIndex((step) => /pg_stat_statements/.test(step.run ?? ''));
    expect(load).toBeGreaterThanOrEqual(0);
    expect(load).toBeLessThan(steps.findIndex((step) => step.run === 'npm run db:migrate'));
    expect(steps[load].env).toEqual({ POSTGRES_CONTAINER: '${{ job.services.postgres.id }}' });
    expect(steps[load].run).toContain("ALTER SYSTEM SET shared_preload_libraries = 'pg_stat_statements'");
    expect(steps[load].run).toContain('docker restart "$POSTGRES_CONTAINER"');
    // The step ends on the proof, so a restart that did not load the module fails the run.
    expect(steps[load].run.trim().split('\n').at(-1)).toMatch(/SHOW shared_preload_libraries.*\| grep -qx pg_stat_statements$/);
    for (const key of ['if', 'continue-on-error', 'shell']) expect(steps[load][key]).toBeUndefined();
  });

  it('tests against Postgres 17', () => {
    const images = Object.values(ci.jobs).flatMap((job) => Object.values(job.services ?? {}).map((s) => s.image));
    expect(images.length).toBeGreaterThan(0);
    for (const image of images) expect(image).toMatch(/^postgres:17\.\d+-alpine$/);
  });

  it('caches the Playwright browser and the Next build cache under keys that do not change per commit', () => {
    const caches = stepsOf(ci).filter(({ step }) => step.uses?.startsWith('actions/cache@'));
    const paths = caches.map(({ step }) => step.with.path);
    expect(paths).toContain('~/.cache/ms-playwright');
    expect(paths.filter((path) => path === '.next/cache/turbopack')).toHaveLength(2);
    for (const { step } of caches) {
      expect(step.with.key).not.toMatch(/github\.(sha|run_id|run_number|run_attempt|ref)/);
      expect(step.with.key).not.toMatch(/hashFiles\('(?!package-lock\.json'\))/);
    }
  });
});

describe('after-deploy.yml', () => {
  const workflow = load('after-deploy.yml');

  it('starts from a deployment status, a daily schedule or by hand, and nothing else', () => {
    expect(Object.keys(workflow.on).sort()).toEqual(['deployment_status', 'schedule', 'workflow_dispatch']);
    expect(workflow.on.schedule).toHaveLength(1);
    expect(workflow.on.schedule[0].cron).toMatch(/^\d+ \d+ \* \* \*$/);
    expect(workflow.permissions).toEqual({ contents: 'read' });
    expect(workflow.defaults).toBeUndefined();
  });

  it('warms only after a successful production deployment or by hand', () => {
    const { warm } = workflow.jobs;
    expect(warm.if.replace(/\s+/g, ' ').trim()).toBe(
      "(github.event_name == 'deployment_status' && github.event.deployment_status.state == 'success' && startsWith(github.event.deployment.environment, 'Production')) || (github.event_name == 'workflow_dispatch' && inputs.task == 'warm')",
    );
  });

  it('queries daily and by hand, with its own condition', () => {
    const { keepalive } = workflow.jobs;
    expect(keepalive.if.replace(/\s+/g, ' ').trim()).toBe(
      "github.event_name == 'schedule' || (github.event_name == 'workflow_dispatch' && inputs.task == 'keepalive')",
    );
  });

  // A group shared with skipped runs would let a preview deployment cancel the production one.
  it('lets only a newer run of the same kind cancel a warming run', () => {
    expect(workflow.concurrency).toBeUndefined();
    expect(workflow.jobs.warm.concurrency).toEqual({
      group: 'after-deploy-${{ github.event.deployment.environment }}-${{ github.event.deployment_status.state }}',
      'cancel-in-progress': true,
    });
    expect(workflow.jobs.keepalive.concurrency).toBeUndefined();
  });

  it('runs the script without installing packages, secrets or a chosen address', () => {
    const runs = stepsOf(workflow).map(({ step }) => step.run).filter(Boolean);
    expect(runs).toEqual(['node scripts/after-deploy.mjs warm', 'node scripts/after-deploy.mjs keepalive']);
    expect(text['after-deploy.yml']).not.toMatch(/secrets\.|github\.token|https?:\/\//);
    for (const job of Object.values(workflow.jobs)) {
      expect(job['timeout-minutes']).toBeGreaterThan(0);
      expect(job['continue-on-error']).toBeUndefined();
      expect(job.permissions).toBeUndefined();
      expect(job.env).toBeUndefined();
      expect(job.defaults).toBeUndefined();
      for (const step of job.steps) {
        expect(step['continue-on-error']).toBeUndefined();
        expect(step.if).toBeUndefined();
        expect(step.shell).toBeUndefined();
      }
    }
  });
});

describe('lighthouse.yml', () => {
  const workflow = load('lighthouse.yml');
  const { steps } = workflow.jobs.lighthouse;
  const indexOf = (pattern) => steps.findIndex((step) => pattern.test(step.run ?? ''));
  const audit = steps[indexOf(/lhci autorun/)];
  const wait = steps[indexOf(/lighthouse-target\.mjs wait/)];
  const post = steps[indexOf(/lighthouse-target\.mjs post/)];

  it('keeps its triggers, permissions and time limit', () => {
    expect(workflow.on).toEqual({ push: { branches: ['main'] }, pull_request: { branches: ['main'] } });
    expect(workflow.permissions).toEqual({ contents: 'read', deployments: 'read' });
    expect(workflow.env).toBeUndefined();
    expect(Object.keys(workflow.jobs)).toEqual(['lighthouse']);
    expect(workflow.jobs.lighthouse.env).toBeUndefined();
    expect(workflow.jobs.lighthouse.permissions).toBeUndefined();
    expect(steps[0].with).toEqual({ 'persist-credentials': false });
  });

  // The job holds the deployment-protection bypass secret.
  it('installs only the locked Lighthouse tools and never downloads at run time', () => {
    const installs = steps.filter((step) => /\bnpm (ci|install|i)\b/.test(step.run ?? ''));
    expect(installs).toHaveLength(1);
    expect(installs[0]).toMatchObject({ 'working-directory': 'tools/lighthouse', run: 'npm ci --ignore-scripts' });
    expect(installs[0].env).toBeUndefined();
    for (const step of steps) expect(step.run ?? '').not.toMatch(/\b(npx|npm exec|yarn|pnpm)\b/);
    expect(audit.run).toContain('tools/lighthouse/node_modules/.bin/lhci autorun');
    // From the repository root: the publish guard and the upload read .lighthouseci there.
    expect(audit['working-directory']).toBeUndefined();
  });

  it('gives the secrets to the audit step alone, and skips it for forks', () => {
    for (const step of steps) {
      if (step !== audit) expect(JSON.stringify(step)).not.toMatch(/secrets\./);
    }
    expect(audit.if).toBe("github.event_name != 'pull_request' || github.event.pull_request.head.repo.full_name == github.repository");
  });

  it('cannot ignore a failed audit, and hands the step the event and the secrets', () => {
    expect(workflow.defaults).toBeUndefined();
    for (const key of ['continue-on-error', 'defaults']) expect(workflow.jobs.lighthouse[key]).toBeUndefined();
    for (const step of steps) expect(step['continue-on-error']).toBeUndefined();
    expect(audit.shell).toBeUndefined();
    expect(audit.env).toEqual({
      TARGET_BASE: '${{ steps.target.outputs.base }}',
      LHCI_CONFIG: '${{ steps.target.outputs.config }}',
      POST_PATH: '${{ steps.post.outputs.path }}',
      IS_PR: "${{ github.event_name == 'pull_request' }}",
      IS_PUSH: "${{ github.event_name == 'push' }}",
      // Only pull request runs send it, so a push does not hand it to lhci and Chrome.
      VERCEL_BYPASS: expression("github.event_name == 'pull_request' && secrets." + BYPASS_NAME + " || ''"),
      LHCI_GITHUB_APP_TOKEN: expression('secrets.' + LHCI_APP),
    });
  });

  // The audit step's own script, run as GitHub runs it (`bash -e`), with a stand-in for lhci.
  describe('the audit step script', () => {
    let dir;
    beforeEach(() => {
      dir = mkdtempSync(path.join(tmpdir(), 'audit-step-'));
      const bin = path.join(dir, 'tools/lighthouse/node_modules/.bin');
      for (const folder of [bin, path.join(dir, 'runner')]) mkdirSync(folder, { recursive: true });
      for (const name of ['.lighthouserc.json', '.lighthouserc.preview.json']) {
        copyFileSync(new URL(`../${name}`, import.meta.url), path.join(dir, name));
      }
      writeFileSync(path.join(bin, 'lhci'), '#!/bin/sh\nprintf \'%s\\n\' "$@" > args\nexit "${LHCI_EXIT:-0}"\n');
      chmodSync(path.join(bin, 'lhci'), 0o755);
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    const run = (env, includeArgs = false) => {
      const result = spawnSync('bash', ['-e', '-c', audit.run], {
        cwd: dir,
        encoding: 'utf8',
        env: { PATH: process.env.PATH, RUNNER_TEMP: path.join(dir, 'runner'), TARGET_BASE: 'https://site.test', ...env },
      });
      const args = readFileSync(path.join(dir, 'args'), 'utf8').trim().split('\n');
      const config = args.find((arg) => arg.startsWith('--config=')).slice('--config='.length);
      const urls = args.filter((arg) => arg.startsWith('--collect.url=')).map((arg) => arg.slice('--collect.url='.length));
      return { status: result.status, config, urls, ...(includeArgs ? { args: args.filter(Boolean) } : {}) };
    };
    const PAGES = ['https://site.test/', 'https://site.test/blogs', 'https://site.test/portfolio'];
    const push = { IS_PR: 'false', IS_PUSH: 'true', LHCI_CONFIG: '.lighthouserc.json', POST_PATH: '/blogs/a-post', VERCEL_BYPASS: STAND_IN };
    const pull = { IS_PR: 'true', IS_PUSH: 'false', LHCI_CONFIG: '.lighthouserc.preview.json', POST_PATH: '', VERCEL_BYPASS: STAND_IN };

    it('audits the pages and the post on a push, without the bypass header', () => {
      expect(run(push)).toEqual({ status: 0, config: '.lighthouserc.json', urls: [...PAGES, 'https://site.test/blogs/a-post'] });
    });

    it('saves trace assets only for a push audit', () => {
      const pushArgs = run(push, true).args;
      const pullArgs = run(pull, true).args;
      expect(pushArgs).toContain('--collect.settings.saveAssets=true');
      expect(pullArgs).not.toContain('--collect.settings.saveAssets=true');
    });

    // The reports embed the header, so they stay on the runner, outside the checkout.
    it('sends the header from a pull request with a config and reports under RUNNER_TEMP only', () => {
      const result = run(pull);
      expect(result).toEqual({ status: 0, config: path.join(dir, 'runner/lighthouserc.bypass.json'), urls: PAGES });
      const { ci } = JSON.parse(readFileSync(result.config, 'utf8'));
      expect(ci.collect.settings.extraHeaders).toEqual({ 'x-vercel-protection-bypass': STAND_IN });
      expect(ci.upload).toEqual({ target: 'filesystem', outputDir: path.join(dir, 'runner/lighthouse-reports') });
    });

    // Dependabot's pull request runs get no Actions secrets, so this is the only run of a bumped lhci before main.
    it.each([['works', '0', 0], ['is broken', '1', 1]])('skips a protected preview without the secret, after lhci %s', (_name, exit, status) => {
      writeFileSync(path.join(dir, 'curl'), '#!/bin/sh\nprintf 401\n');
      chmodSync(path.join(dir, 'curl'), 0o755);
      const result = spawnSync('bash', ['-e', '-c', audit.run], {
        cwd: dir,
        encoding: 'utf8',
        env: { PATH: `${dir}:${process.env.PATH}`, RUNNER_TEMP: path.join(dir, 'runner'), TARGET_BASE: 'https://site.test', ...pull, VERCEL_BYPASS: UNSET, LHCI_EXIT: exit },
      });
      expect(result.status).toBe(status);
      // Nothing but the version check: the protection page is never audited.
      expect(readFileSync(path.join(dir, 'args'), 'utf8')).toBe('--version\n');
    });

    it.each([['push', push], ['pull request', pull]])('fails when lhci fails on a %s', (_name, env) => {
      expect(run({ ...env, LHCI_EXIT: '1' }).status).toBe(1);
    });
  });

  it('waits for the production deployment of a push, with the job token, then picks a post', () => {
    for (const step of [wait, post]) {
      expect(step.if).toBe("github.event_name == 'push'");
      expect(step['continue-on-error']).toBeUndefined();
    }
    expect(wait.env).toEqual({ GH_TOKEN: expression('github.token'), SHA: '${{ github.sha }}' });
    expect(post.env).toBeUndefined();
    expect(audit.env.POST_PATH).toBe(`\${{ steps.${post.id}.outputs.path }}`);
    expect(indexOf(/lighthouse-target\.mjs wait/)).toBeLessThan(indexOf(/lighthouse-target\.mjs post/));
    expect(indexOf(/lighthouse-target\.mjs post/)).toBeLessThan(indexOf(/lhci autorun/));
  });

  it('audits the address the site is served from', () => {
    const target = steps.find((step) => step.id === 'target');
    expect(target.run).toContain('base=https://www.byjc.dev"');
    const { ci } = JSON.parse(readFileSync(new URL('../.lighthouserc.json', import.meta.url), 'utf8'));
    for (const url of ci.collect.url) expect(new URL(url).origin).toBe('https://www.byjc.dev');
  });

  it('locks the Lighthouse tools and lets Dependabot update them', () => {
    const json = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
    const manifest = json('../tools/lighthouse/package.json');
    expect(manifest.private).toBe(true);
    const version = manifest.devDependencies['@lhci/cli'];
    expect(version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(json('../tools/lighthouse/package-lock.json').packages['node_modules/@lhci/cli'].version).toBe(version);
    const dependabot = matter(`---\n${readFileSync(new URL('../.github/dependabot.yml', import.meta.url), 'utf8')}\n---\n`).data;
    expect(dependabot.updates.filter((u) => u['package-ecosystem'] === 'npm').map((u) => u.directory)).toContain('/tools/lighthouse');
  });
});

describe('all workflows', () => {
  it('pins every action to a commit', () => {
    const uses = allSteps().map(({ step }) => step.uses).filter(Boolean);
    expect(uses.length).toBeGreaterThan(0);
    for (const value of uses) expect(value).toMatch(/@[0-9a-f]{40}$/);
  });

  it('names no secret beyond the two Lighthouse ones', () => {
    // Read from the parsed files, so that comments do not count.
    const parsed = Object.fromEntries(files.map((name) => [name, JSON.stringify(load(name))]));
    const all = Object.values(parsed).join('\n');
    const names = [...all.matchAll(/\bsecrets\.(\w+)/g)].map((m) => m[1]);
    expect([...new Set(names)].sort()).toEqual([LHCI_APP, BYPASS_NAME]);
    // No other way to reach one: secrets['X'], toJSON(secrets), secrets: inherit.
    expect(all.replace(/\bsecrets\.\w+/g, '')).not.toMatch(/\bsecrets\b/i);
    for (const name of ['ci.yml', 'after-deploy.yml']) expect(parsed[name]).not.toMatch(/\bsecrets\b/i);
  });

  // pull_request_target runs with the repository's secrets for a pull request from anyone.
  it('never runs on pull_request_target', () => {
    for (const name of files) expect(Object.keys(load(name).on)).not.toContain('pull_request_target');
  });

  it('keeps the Lighthouse publish guard and artifact policies', () => {
    const steps = load('lighthouse.yml').jobs.lighthouse.steps;
    const guard = steps.find((step) => step.id === 'publish_guard');
    expect(guard.if).toBe('always()');
    expect(guard.run).toContain("grep -rqF 'x-vercel-protection-bypass' .lighthouseci");
    // "Not safe" unless the search itself ran and found nothing.
    expect(guard.run).toMatch(/^rc=2$/m);
    expect(guard.run).toContain('if [ "$rc" -eq 1 ]');

    const uploads = steps.filter((step) => step.uses?.startsWith('actions/upload-artifact@'));
    const artifact = (name) => uploads.find((step) => step.with?.name === name);
    const results = artifact('lighthouse-results');
    expect(results).toBeDefined();
    expect(results.if).toBe("always() && github.event_name == 'push' && steps.publish_guard.outputs.safe == 'true'");
    expect(results.with).toMatchObject({
      name: 'lighthouse-results',
      path: '.lighthouseci/',
      'retention-days': 30,
      'include-hidden-files': true,
    });

    const traces = artifact('lighthouse-traces');
    expect(traces).toBeDefined();
    const selector = steps.find((step) => step.id === 'trace_diagnostics');
    expect(selector.if).toBe("always() && github.event_name == 'push' && steps.publish_guard.outputs.safe == 'true'");
    expect(traces.if).toBe("always() && github.event_name == 'push' && steps.publish_guard.outputs.safe == 'true' && steps.trace_diagnostics.outputs.selected == 'true'");
    expect(traces.with).toMatchObject({
      name: 'lighthouse-traces',
      path: '${{ runner.temp }}/lighthouse-traces/*.trace.json',
      'retention-days': 7,
    });
    expect(traces.with['include-hidden-files']).toBeUndefined();
  });
});
