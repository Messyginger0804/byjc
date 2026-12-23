// Everything that needs no running server: repository and build sizes, first-load JavaScript, build and check times.
import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { lstat, readdir, readFile, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';
import { rssMb } from './proc.mjs';
import { spreadAll } from './stats.mjs';

const run = promisify(execFile);
const compressGzip = promisify(gzip);
const compressBrotli = promisify(brotliCompress);
const HARNESS_DIR = 'scripts/perf/';
const TEXT_ASSET = /\.(js|css|json|svg|txt|html|map)$/;

export async function trackedFiles(root) {
  const { stdout } = await run('git', ['-C', root, 'ls-files', '-z'], { maxBuffer: 64 * 1048576 });
  const files = [];
  for (const name of stdout.split('\0').filter(Boolean)) {
    // The harness measures the project, not itself. A tracked file deleted on disk counts as gone.
    if (name.startsWith(HARNESS_DIR) || !existsSync(path.join(root, name))) continue;
    files.push({ name, bytes: (await lstat(path.join(root, name))).size });
  }
  const sum = (list) => ({ files: list.length, bytes: list.reduce((total, file) => total + file.bytes, 0) });
  return {
    tracked: sum(files),
    public: sum(files.filter((file) => file.name.startsWith('public/'))),
    src: sum(files.filter((file) => file.name.startsWith('src/'))),
    largest: [...files].sort((a, b) => b.bytes - a.bytes).slice(0, 25),
  };
}

export async function walk(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await walk(full));
    else if (entry.isFile()) files.push({ name: full, bytes: (await stat(full)).size });
  }
  return files;
}

export async function compressedSizes(file) {
  const content = await readFile(file);
  if (!TEXT_ASSET.test(file)) return { raw: content.length, gzip: content.length, brotli: content.length };
  const [gz, br] = await Promise.all([
    compressGzip(content, { level: 9 }),
    compressBrotli(content, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }),
  ]);
  return { raw: content.length, gzip: gz.length, brotli: br.length };
}

const addSizes = (a, b) => ({ raw: a.raw + b.raw, gzip: a.gzip + b.gzip, brotli: a.brotli + b.brotli });
const NO_SIZE = { raw: 0, gzip: 0, brotli: 0 };

export async function buildSizes(root) {
  const next = path.join(root, '.next');
  const total = (files) => ({ files: files.length, bytes: files.reduce((sum, file) => sum + file.bytes, 0) });
  const standalone = await walk(path.join(next, 'standalone'));
  const statics = await walk(path.join(next, 'static'));
  const inside = (part) => standalone.filter((file) => file.name.includes(`/standalone/${part}/`));

  const sizes = new Map();
  const assets = {};
  for (const { name } of statics) {
    const size = await compressedSizes(name);
    sizes.set(path.relative(root, name), size);
    const kind = /\.(js|css)$/.exec(name)?.[1] ?? 'other';
    assets[kind] ??= { files: 0, ...NO_SIZE };
    assets[kind] = { files: assets[kind].files + 1, ...addSizes(assets[kind], size) };
  }

  // Written by `next build`; lists the chunks each route loads before it is interactive.
  const statsFile = path.join(next, 'diagnostics/route-bundle-stats.json');
  const firstLoadJs = {};
  if (existsSync(statsFile)) {
    for (const { route, firstLoadChunkPaths } of JSON.parse(await readFile(statsFile, 'utf8'))) {
      firstLoadJs[route] = {
        chunks: firstLoadChunkPaths.length,
        ...firstLoadChunkPaths.map((file) => sizes.get(file) ?? NO_SIZE).reduce(addSizes, NO_SIZE),
      };
    }
  }
  return {
    standalone: { ...total(standalone), nodeModulesBytes: total(inside('node_modules')).bytes, publicBytes: total(inside('public')).bytes },
    static: { ...total(statics), assets },
    firstLoadJs,
  };
}

/** The route table of `next build`, as [{ route, mode, revalidate, expire }]. */
export function parseRouteTable(output) {
  const modes = { '○': 'static', '●': 'ssg', 'ƒ': 'dynamic', '◐': 'partial-prerender' };
  return [...output.matchAll(/^[┌├└]\s+([○●ƒ◐])\s+(\/\S*)(?:[ \t]+(\S+)[ \t]+(\S+))?[ \t]*$/gm)]
    .map(([, symbol, route, revalidate, expire]) => ({ route, mode: modes[symbol], revalidate: revalidate ?? null, expire: expire ?? null }));
}

/** Runs a command under /usr/bin/time -v and samples the memory of its whole process tree. */
async function timed(command, args, { cwd, env }) {
  const child = spawn('/usr/bin/time', ['-v', command, ...args], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk) => { stdout += chunk; });
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  let treePeak = 0;
  const sampler = setInterval(() => { treePeak = Math.max(treePeak, rssMb(child.pid)); }, 200);
  const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('close', resolve); });
  clearInterval(sampler);
  const field = (label) => new RegExp(`${label}[^\\n]*: (\\S+)\\n`).exec(stderr)?.[1];
  if (code !== 0) throw new Error(`${command} ${args.join(' ')} exited with ${code}:\n${(stdout + stderr).slice(-4000)}`);
  const seconds = field('Elapsed').split(':').reduce((total, part) => total * 60 + Number(part), 0);
  return {
    output: stdout,
    metrics: {
      wallMs: seconds * 1000,
      cpuMs: (Number(field('User time')) + Number(field('System time'))) * 1000,
      largestProcessRssMb: Number(field('Maximum resident set size')) / 1024,
      treePeakRssMb: treePeak,
    },
  };
}

export async function measureBuild(root, env, repeats) {
  const runs = { cold: [], warm: [] };
  let output = '';
  for (let index = 0; index < repeats; index += 1) {
    await rm(path.join(root, '.next'), { recursive: true, force: true });
    const cold = await timed('npm', ['run', 'build'], { cwd: root, env });
    const warm = await timed('npm', ['run', 'build'], { cwd: root, env });
    output = cold.output;
    runs.cold.push(cold.metrics);
    runs.warm.push(warm.metrics);
  }
  return { cold: spreadAll(runs.cold), warm: spreadAll(runs.warm), output, routes: parseRouteTable(output) };
}

export async function measureChecks(root, env, repeats) {
  // Tests choose their own NODE_ENV and must not see the bench database or its settings.
  const checkEnv = { PATH: env.PATH, HOME: env.HOME, ...(env.TMPDIR ? { TMPDIR: env.TMPDIR } : {}) };
  const results = {};
  for (const [name, script] of [['lint', 'lint'], ['test', 'test:run']]) {
    const runs = [];
    for (let index = 0; index < repeats; index += 1) {
      runs.push((await timed('npm', ['run', script], { cwd: root, env: checkEnv })).metrics);
    }
    results[name] = spreadAll(runs);
  }
  return results;
}
