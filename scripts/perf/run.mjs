// One entry point for the whole benchmark. See README.md for the flags, the method and the result schema.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, statfs, writeFile } from 'node:fs/promises';
import { cpus, loadavg, release, tmpdir, totalmem } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { launchBrowser, measureClick, measurePage, measureSlowPage, PROFILES } from './lib/browser.mjs';
import { databaseBytesReceived, openBenchDatabase, openDatabaseStats } from './lib/db.mjs';
import { createAgent, request, runLoad } from './lib/load.mjs';
import { adjustCpu, startProbe } from './lib/probe.mjs';
import { documentSizes, isAbsentRoute, judgeSchedule, selectRoutes } from './lib/probes.mjs';
import { cpuBetween, cpuSnapshot, peakRssMb, rssMb } from './lib/proc.mjs';
import { assertBenchSite } from './lib/requests.mjs';
import { BROWSER_PAGES, CLICKS, ROUTES } from './lib/routes.mjs';
import { loadBenchEnv, REPO_ROOT } from './lib/safety.mjs';
import { assembleServer, startServer } from './lib/server.mjs';
import { buildSizes, measureBuild, measureChecks, trackedFiles } from './lib/static.mjs';
import { spread, spreadAll } from './lib/stats.mjs';
import { seed } from './seed.mjs';

const { values: flags } = parseArgs({
  options: {
    label: { type: 'string', default: 'run' },
    out: { type: 'string' },
    port: { type: 'string', default: '3410' },
    repeats: { type: 'string', default: '3' },
    requests: { type: 'string', default: '320' },
    'max-seconds': { type: 'string', default: '45' },
    'browser-runs': { type: 'string', default: '5' },
    routes: { type: 'string' },
    'optional-routes': { type: 'string' },
    'schedule-seconds': { type: 'string', default: '30' },
    'build-root': { type: 'string' },
    'skip-build': { type: 'boolean', default: false },
    'skip-checks': { type: 'boolean', default: false },
    'skip-load': { type: 'boolean', default: false },
    'skip-browser': { type: 'boolean', default: false },
    'skip-schedule': { type: 'boolean', default: false },
    'skip-seed': { type: 'boolean', default: false },
  },
});
const buildRoot = flags['build-root'] ? path.resolve(flags['build-root']) : REPO_ROOT;
const skipBuild = flags['skip-build'] || buildRoot !== REPO_ROOT;
const port = Number(flags.port);
const repeats = Number(flags.repeats);
const requests = Number(flags.requests);
const phaseMs = Number(flags['max-seconds']) * 1000;
// Phases are sized in requests, not seconds: how far V8 has optimized the server depends on the number of
// requests served, and a busy machine serves fewer per second. A phase that hits the time limit is not
// comparable (stopping /blogs after 64 instead of 480 requests raised its CPU per request by 28%), so it warns.
const PHASES = {
  warmup: { concurrency: 8, maxRequests: Math.round(requests * 1.25), durationMs: phaseMs },
  c1: { concurrency: 1, maxRequests: Math.round(requests / 4), durationMs: phaseMs },
  c32: { concurrency: 32, maxRequests: requests, durationMs: phaseMs },
};
const LEVELS = ['c1', 'c32'];
const SLOW_RUNS = 3;
const SCHEDULE_PATHS = ['/', '/blogs', '/categories/all', '/feed.xml', '/sitemap.xml'];
const SCHEDULE_SLUG = 'perf-schedule-probe';
const SCHEDULE_TITLE = 'PerfScheduleProbe';
const RERENDER_NAME = 'Perf Reader Rerender';
const HEADERS = ['cache-control', 'x-nextjs-cache', 'x-nextjs-prerender', 'content-encoding', 'content-length', 'content-type', 'vary', 'etag'];

const warnings = [];
const say = (message) => process.stderr.write(`[perf ${new Date().toISOString().slice(11, 19)}] ${message}\n`);

function pickHeaders(response) {
  const picked = { status: response.status };
  for (const name of HEADERS) picked[name] = response.headers[name] ?? null;
  return picked;
}

/** CPU, statements, database time and database bytes that `work` costs, including what follows the response. */
async function account({ server, stats, probe, databasePort }, work) {
  await server.settle();
  await stats.reset();
  probe.begin();
  const bytesBefore = await databaseBytesReceived(server.pid, databasePort);
  const cpuBefore = cpuSnapshot(server.pid);
  const result = await work();
  await server.settle();
  const cpuMs = cpuBetween(cpuBefore, cpuSnapshot(server.pid));
  const probeMs = await probe.end();
  const bytesAfter = await databaseBytesReceived(server.pid, databasePort);
  return {
    result,
    cpuMs,
    adjustedCpuMs: adjustCpu(cpuMs, probeMs),
    probeMs,
    database: await stats.read(),
    databaseBytes: bytesAfter === null ? null : bytesAfter - bytesBefore,
  };
}

/** One request to a server that has served nothing yet. */
async function measureFirstRequest(context, route) {
  const agent = createAgent(1);
  try {
    const { result, cpuMs, adjustedCpuMs, probeMs, database, databaseBytes } = await account(
      context,
      () => request({ port, path: route.path, agent }),
    );
    return {
      headers: pickHeaders(result),
      queries: database.queries,
      metrics: {
        latencyMs: result.latencyMs,
        ttfbMs: result.ttfbMs,
        cpuMs,
        adjustedCpuMs,
        probeMs,
        statements: database.statements,
        dbTimeMs: database.dbTimeMs,
        dbBytes: databaseBytes,
        wireBytes: result.wireBytes,
        bodyBytes: result.bodyBytes,
      },
    };
  } finally {
    agent.destroy();
  }
}

async function measureLevel(context, route, level) {
  const { result, cpuMs, adjustedCpuMs, probeMs, database, databaseBytes } = await account(
    context,
    () => runLoad({ port, path: route.path, expectStatus: route.expectStatus, ...PHASES[level] }),
  );
  const perRequest = (total) => (total === null ? null : total / result.requests);
  return {
    ...result,
    cpuMsPerRequest: perRequest(cpuMs),
    adjustedCpuMsPerRequest: perRequest(adjustedCpuMs),
    probeMs,
    statementsPerRequest: perRequest(database.statements),
    dbMsPerRequest: perRequest(database.dbTimeMs),
    dbBytesPerRequest: perRequest(databaseBytes),
  };
}

/** What a visitor's comment costs: the post itself, then the next view of the page it was left on. */
async function measureRerender(context, route) {
  const { database } = context;
  const slug = route.path.split('/').pop();
  const agent = createAgent(1);
  // Every client shares one rate-limit bucket without a proxy, and repeats would empty it.
  await database.query('DELETE FROM rate_limit_buckets');
  try {
    await request({ port, path: route.path, agent });
    const part = async (options) => {
      const { result, cpuMs, adjustedCpuMs, database: sql, databaseBytes } = await account(context, () => request({ port, agent, ...options }));
      return {
        status: result.status,
        cache: result.headers['x-nextjs-cache'] ?? null,
        metrics: { latencyMs: result.latencyMs, cpuMs, adjustedCpuMs, statements: sql.statements, dbBytes: databaseBytes },
      };
    };
    const comment = await part({
      path: `/api/comments/${slug}`, method: 'POST', body: JSON.stringify({ name: RERENDER_NAME, body: `Rerender probe ${Date.now()}.` }),
    });
    const page = await part({ path: route.path });
    return { comment, page };
  } finally {
    agent.destroy();
    await database.query('DELETE FROM comments WHERE name = $1', [RERENDER_NAME]);
  }
}

/** A fresh server per route and repeat: memory and cold cost belong to that route alone. */
async function measureRoute(shared, route) {
  const { files, env } = shared;
  await files.reset();
  const server = await startServer({ ...files, port, env });
  try {
    const context = { ...shared, server };
    const cold = await measureFirstRequest(context, route);
    const warmup = await runLoad({ port, path: route.path, expectStatus: route.expectStatus, ...PHASES.warmup });
    await server.settle();
    const warmIdleRssMb = rssMb(server.pid);
    const agent = createAgent(1);
    const warmSample = await request({ port, path: route.path, agent });
    const plain = await request({ port, path: route.path, agent, headers: { 'Accept-Encoding': 'identity' }, keepBody: true });
    agent.destroy();
    const levels = {};
    for (const level of LEVELS) levels[level] = await measureLevel(context, route, level);
    const cutShort = (result, phase) => result.requests + result.errors < PHASES[phase].maxRequests;
    return {
      timeLimited: cutShort(warmup, 'warmup') || LEVELS.some((level) => cutShort(levels[level], level)),
      start: { startMs: server.startMs, startupCpuMs: server.startupCpuMs, idleRssMb: server.idleRssMb },
      cold,
      warmHeaders: pickHeaders(warmSample),
      levels,
      document: documentSizes(plain.body),
      memory: { warmIdleRssMb, afterLoadRssMb: rssMb(server.pid), peakRssMb: peakRssMb(server.pid) },
      // Last, so the comment it posts and removes touches no other number.
      rerender: route.rerender ? await measureRerender(context, route) : null,
    };
  } finally {
    await server.stop();
  }
}

/** A prerendered page past its revalidate time: the first visit gets the old page and pays for a new one. */
async function measureStale(shared, route) {
  const { files, env } = shared;
  await files.reset({ stalePages: [route.prerendered] });
  const server = await startServer({ ...files, port, env });
  try {
    return await measureFirstRequest({ ...shared, server }, route);
  } finally {
    await server.stop();
  }
}

/** Every post once on a warmed-up server (a crawler after a deployment): the price of one post render. */
async function measurePostSweep(shared, slugs) {
  const { files, env } = shared;
  await files.reset();
  const server = await startServer({ ...files, port, env });
  const agent = createAgent(1);
  try {
    const [first, ...rest] = slugs;
    await request({ port, path: `/blogs/${first}`, agent });
    const { cpuMs, adjustedCpuMs, database, databaseBytes } = await account({ ...shared, server }, async () => {
      for (const slug of rest) await request({ port, path: `/blogs/${slug}`, agent });
    });
    return {
      cpuMsPerPost: cpuMs / rest.length,
      adjustedCpuMsPerPost: adjustedCpuMs / rest.length,
      statementsPerPost: database.statements === null ? null : database.statements / rest.length,
      dbBytesPerPost: databaseBytes === null ? null : databaseBytes / rest.length,
      rssAfterMb: rssMb(server.pid),
    };
  } finally {
    agent.destroy();
    await server.stop();
  }
}

/**
 * A post scheduled to appear while the server runs, inserted before its first request (a direct insert purges
 * nothing). Records the shared cache window each path sends, and whether the post shows up once it is due.
 */
async function measureSchedule(shared, seconds) {
  const { files, env, database } = shared;
  const paths = [...SCHEDULE_PATHS, `/blogs/${SCHEDULE_SLUG}`];
  const remove = () => database.query('DELETE FROM blogs WHERE slug = $1', [SCHEDULE_SLUG]);
  await files.reset();
  await remove();
  const publishAt = Date.now() + seconds * 1000;
  await database.query(
    `INSERT INTO blogs (title, description, content, slug, tags, is_published, published_at, updated_at)
     VALUES ($1, 'Scheduled by the harness.', 'Scheduled by the harness.', $2, '{software development}', true, $3, $3)`,
    [SCHEDULE_TITLE, SCHEDULE_SLUG, new Date(publishAt)],
  );
  let server;
  const agent = createAgent(1);
  const ask = async (route) => {
    const secondsLeft = (publishAt - Date.now()) / 1000;
    const response = await request({ port, path: route, agent, headers: { 'Accept-Encoding': 'identity' }, keepBody: true });
    const marker = route === '/sitemap.xml' ? `/blogs/${SCHEDULE_SLUG}` : SCHEDULE_TITLE;
    return {
      status: response.status,
      cacheControl: response.headers['cache-control'] ?? null,
      cache: response.headers['x-nextjs-cache'] ?? null,
      secondsLeft,
      listed: response.body.toString().includes(marker),
    };
  };
  try {
    server = await startServer({ ...files, port, env });
    const before = [];
    for (const route of paths) before.push(await ask(route));
    if (before.at(-1).secondsLeft <= 0) warnings.push('schedule: the first requests ran past the publish time; raise --schedule-seconds');
    await sleep(Math.max(0, publishAt + 2000 - Date.now()));
    const result = {};
    for (const [index, route] of paths.entries()) {
      // Twice: the first visitor after a window ends may still be served the old copy while it is renewed.
      const first = await ask(route);
      await server.settle();
      const second = await ask(route);
      result[route] = { ...judgeSchedule(before[index], [first, second]), answers: [before[index], first, second] };
    }
    return { dueInSeconds: seconds, paths: result };
  } finally {
    agent.destroy();
    if (server) await server.stop();
    await remove();
  }
}

/** Optional routes the build answers with 404 are left out, so an old build can be measured next to a new one. */
async function presentRoutes(shared, routes) {
  if (!routes.some((route) => route.optional)) return { present: routes, skipped: [] };
  const { files, env } = shared;
  await files.reset();
  const server = await startServer({ ...files, port, env });
  const agent = createAgent(1);
  try {
    const skipped = [];
    for (const route of routes.filter((entry) => entry.optional)) {
      const { status } = await request({ port, path: route.path, agent });
      if (isAbsentRoute(route, status)) skipped.push(route.key);
    }
    return { present: routes.filter((route) => !skipped.includes(route.key)), skipped };
  } finally {
    agent.destroy();
    await server.stop();
  }
}

/** Repeats of a first request must hit the same cache state, or the server was not really fresh. */
function checkRepeats(key, phase, runs) {
  const states = new Set(runs.map((entry) => `${entry.headers.status} ${entry.headers['x-nextjs-cache']} statements=${entry.metrics.statements}`));
  if (states.size > 1) warnings.push(`${key}: ${phase} repeats differ (${[...states].join('; ')})`);
}

function summarizeRerender(name, runs) {
  if (runs.some((run) => run.comment.status !== 201 || run.page.status !== 200)) {
    warnings.push(`${name}: the rerender probe got ${runs[0].comment.status} for the comment and ${runs[0].page.status} for the page`);
  }
  return {
    comment: spreadAll(runs.map((run) => run.comment.metrics)),
    page: { ...spreadAll(runs.map((run) => run.page.metrics)), cache: runs[0].page.cache },
  };
}

async function measureLoad(shared, routes, slugs) {
  const samples = new Map(routes.map((route) => [route.key, []]));
  const stale = new Map(routes.filter((route) => route.prerendered).map((route) => [route.key, []]));
  const sweeps = [];
  // The repeat is the outer loop, so a busy spell on the machine touches one sample of many routes
  // instead of every sample of one route, and the median drops it.
  for (let index = 0; index < repeats; index += 1) {
    for (const route of routes) {
      say(`load ${index + 1}/${repeats} ${route.key}`);
      samples.get(route.key).push(await measureRoute(shared, route));
      if (route.prerendered) stale.get(route.key).push(await measureStale(shared, route));
    }
    if (slugs.length > 1) sweeps.push(await measurePostSweep(shared, slugs));
  }
  for (const [key, runs] of samples) {
    checkRepeats(key, 'cold', runs.map((entry) => entry.cold));
    const errors = runs.reduce((sum, entry) => sum + LEVELS.reduce((total, level) => total + entry.levels[level].errors, 0), 0);
    if (errors) warnings.push(`${key}: ${errors} requests failed or had an unexpected status`);
    if (runs.some((entry) => entry.timeLimited)) warnings.push(`${key}: a phase hit --max-seconds, so its CPU per request is too high`);
  }
  for (const [key, runs] of stale) {
    checkRepeats(key, 'stale', runs);
    if (runs[0].headers['x-nextjs-cache'] !== 'STALE') warnings.push(`${key}: the stale visit was served as ${runs[0].headers['x-nextjs-cache']}`);
  }
  const all = [...samples.values()].flat();
  return {
    probeMs: spread(all.map((sample) => sample.levels.c32.probeMs)),
    server: spreadAll(all.map((sample) => sample.start)),
    postSweep: spreadAll(sweeps),
    routes: Object.fromEntries(routes.map((route) => {
      const runs = samples.get(route.key);
      const staleRuns = stale.get(route.key);
      return [route.key, {
        path: route.path,
        headers: { cold: runs[0].cold.headers, warm: runs[0].warmHeaders },
        cold: { ...spreadAll(runs.map((entry) => entry.cold.metrics)), queries: runs[0].cold.queries },
        ...(staleRuns ? {
          stale: { ...spreadAll(staleRuns.map((entry) => entry.metrics)), queries: staleRuns[0].queries, headers: staleRuns[0].headers },
        } : {}),
        ...Object.fromEntries(LEVELS.map((level) => [level, spreadAll(runs.map((entry) => entry.levels[level]))])),
        document: spreadAll(runs.map((entry) => entry.document)),
        ...(route.rerender ? { rerender: summarizeRerender(route.key, runs.map((entry) => entry.rerender)) } : {}),
        memory: spreadAll(runs.map((entry) => entry.memory)),
      }];
    })),
  };
}

async function measureBrowser(shared) {
  const { files, env } = shared;
  await files.reset();
  const server = await startServer({ ...files, port, env });
  const browser = await launchBrowser();
  try {
    const runs = Number(flags['browser-runs']);
    const results = {};
    for (const profile of Object.keys(PROFILES)) {
      results[profile] = {};
      for (const page of BROWSER_PAGES) {
        say(`browser ${profile} ${page.key}`);
        results[profile][page.key] = await measurePage(browser, {
          port, path: page.path, profile, runs, serverPid: server.pid, measureIdle: page.key === '/',
        });
        // Scrolling on aborts images that are no longer needed; anything else means a visit was incomplete.
        const failed = results[profile][page.key].failedRequests.filter((entry) => !entry.startsWith('net::ERR_ABORTED'));
        if (failed.length) warnings.push(`browser ${profile} ${page.key}: ${failed.length} failed requests, first: ${failed[0]}`);
      }
    }
    const slow = {};
    for (const page of BROWSER_PAGES) {
      say(`browser slow phone ${page.key}`);
      slow[page.key] = await measureSlowPage(browser, { port, path: page.path, runs: Math.min(SLOW_RUNS, runs) });
    }
    const clicks = {};
    for (const click of CLICKS) {
      say(`browser ${click.key}`);
      clicks[click.key] = await measureClick(browser, { port, click, runs });
      if (clicks[click.key].error) warnings.push(`browser ${click.key}: ${clicks[click.key].error}`);
    }
    return { version: browser.version(), serverPeakRssMb: spread([peakRssMb(server.pid)]), profiles: results, slow, clicks };
  } finally {
    await browser.close();
    await server.stop();
  }
}

function describeEnvironment(env) {
  const git = (...args) => execFileSync('git', ['-C', REPO_ROOT, ...args], { encoding: 'utf8' }).trimEnd();
  const next = JSON.parse(readFileSync(path.join(REPO_ROOT, 'node_modules/next/package.json'), 'utf8')).version;
  return {
    commit: git('rev-parse', 'HEAD'),
    changedFiles: git('status', '--porcelain').split('\n').filter(Boolean).map((line) => line.slice(3)),
    node: process.version,
    next,
    kernel: release(),
    cpus: cpus().length,
    cpuModel: cpus()[0].model,
    memoryGb: Math.round(totalmem() / 2 ** 30),
    databasePort: Number(new URL(env.DATABASE_URL).port || 5432),
    loadAverageAtStart: loadavg(),
  };
}

function resolveOutput() {
  const file = path.resolve(flags.out ?? path.join(tmpdir(), 'byjc-perf-results', `${flags.label}.json`));
  if (!path.relative(REPO_ROOT, file).startsWith('..')) {
    throw new Error(`Refusing to write results inside the repository: ${file}`);
  }
  return file;
}

/** A build takes about 250 MB, a run without one far less. Filling a shared disk would break more than this run. */
async function requireFreeSpace() {
  const neededMb = skipBuild ? 256 : 768;
  for (const directory of [REPO_ROOT, tmpdir()]) {
    const { bavail, bsize } = await statfs(directory);
    const freeMb = Math.round((bavail * bsize) / 1048576);
    if (freeMb < neededMb) throw new Error(`Only ${freeMb} MB free on the disk of ${directory}; ${neededMb} MB are needed.`);
  }
}

async function main() {
  const output = resolveOutput();
  await requireFreeSpace();
  const env = loadBenchEnv();
  if (!flags['skip-browser']) assertBenchSite(env, port);
  const environment = describeEnvironment(env);
  const routes = selectRoutes(ROUTES, flags.routes, flags['optional-routes']);
  if (!routes.length) throw new Error(`No route matches --routes. Known: ${ROUTES.map((route) => route.key).join(', ')}`);

  const result = { schemaVersion: 2, label: flags.label, startedAt: new Date().toISOString(), environment, settings: { ...flags } };
  // Saved after every part, so a failure late in a long run keeps the finished parts (without `finishedAt`).
  const save = async () => {
    await mkdir(path.dirname(output), { recursive: true });
    await writeFile(output, `${JSON.stringify(result, null, 2)}\n`);
  };
  if (!flags['skip-seed']) {
    say('seed');
    result.dataset = await seed(env);
  }
  if (!skipBuild) {
    say(`build, cold and warm, ${repeats} times`);
    const { output: buildOutput, ...build } = await measureBuild(REPO_ROOT, env, repeats);
    result.build = build;
    await save();
    await writeFile(output.replace(/(\.json)?$/, '.build-output.txt'), buildOutput);
  }
  if (!existsSync(path.join(buildRoot, '.next/standalone/server.js'))) {
    throw new Error(`No standalone build found in ${buildRoot}. Run without --skip-build first.`);
  }
  say('sizes');
  if (buildRoot === REPO_ROOT) result.repository = await trackedFiles(REPO_ROOT);
  result.sizes = await buildSizes(buildRoot);
  if (!skipBuild && !flags['skip-checks']) {
    say('lint and unit tests');
    result.checks = await measureChecks(REPO_ROOT, env, repeats);
  }

  await save();
  const files = await assembleServer(buildRoot);
  const stats = await openDatabaseStats(env);
  const probe = await startProbe();
  const database = await openBenchDatabase(env);
  try {
    const shared = { files, env, stats, probe, database, databasePort: environment.databasePort };
    if (!flags['skip-load']) {
      const { present, skipped } = await presentRoutes(shared, routes);
      if (skipped.length) result.skippedRoutes = skipped;
      Object.assign(result, await measureLoad(shared, present, flags.routes ? [] : result.dataset?.slugs ?? []));
    }
    await save();
    if (!flags['skip-schedule']) {
      say('scheduled post');
      result.schedule = await measureSchedule(shared, Number(flags['schedule-seconds']));
      await save();
    }
    if (!flags['skip-browser']) result.browser = await measureBrowser(shared);
  } finally {
    probe.close();
    await database.end();
    await stats.close();
    await files.remove();
  }
  environment.loadAverageAtEnd = loadavg();
  result.warnings = warnings;
  warnings.forEach((warning) => say(`WARNING ${warning}`));
  result.finishedAt = new Date().toISOString();
  await save();
  process.stdout.write(`${output}\n`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
