// Checks a finished build and the repository against scripts/budgets/limits/*.json. See README.md.
//   npm run build && node scripts/budgets/run.mjs
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { compressedSizes } from '../perf/lib/static.mjs';
import { filesUnder, openBuild } from './lib/build.mjs';
import { checkLimits } from './lib/check.mjs';

const LIMITS_DIR = fileURLToPath(new URL('limits/', import.meta.url));
const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url));

async function sizesOf(files) {
  const total = { raw: 0, gzip: 0, brotli: 0 };
  for (const file of files) {
    const size = await compressedSizes(file);
    for (const key of Object.keys(total)) total[key] += size[key];
  }
  return total;
}

const bytesOf = async (files) => (await Promise.all(files.map(async (file) => (await stat(file)).size))).reduce((sum, size) => sum + size, 0);

/** The measured values, in the shape the limits name them. */
async function report(root) {
  const build = openBuild(root);
  const routes = Object.fromEntries([...await build.routes()].sort().map(([name, { mode, window }]) => [
    name, { mode, ...(window === null ? {} : { revalidateSeconds: window === Infinity ? 'never' : window }) },
  ]));
  const firstLoadJs = {};
  for (const [name, files] of [...await build.firstLoads()].sort()) firstLoadJs[name] = await sizesOf(files);
  const html = {};
  for (const name of Object.keys(routes)) {
    const file = await build.document(name);
    if (file) html[name] = await sizesOf([file]);
  }
  const lazy = [];
  for (const file of await build.lazyChunks()) lazy.push({ file: path.relative(root, file), ...await sizesOf([file]) });
  const traced = await build.tracedPublicFiles();
  return {
    routes,
    firstLoadJs,
    html,
    largestLazyChunks: lazy.sort((a, b) => b.gzip - a.gzip).slice(0, 5),
    css: await sizesOf(await build.staticFiles('.css')),
    fontBytes: await bytesOf(await build.staticFiles('.woff2')),
    tracedPublic: { files: traced.size, bytes: [...traced.values()].reduce((sum, size) => sum + size, 0) },
    imageWidths: await build.imageWidths(),
    publicBytes: await bytesOf(await filesUnder(path.join(root, 'public'))),
  };
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { root: { type: 'string', default: REPO_ROOT }, report: { type: 'boolean', default: false } },
  });
  const root = path.resolve(values.root);
  if (values.report) {
    process.stdout.write(`${JSON.stringify(await report(root), null, 2)}\n`);
    return;
  }
  const files = positionals.length
    ? positionals.map((file) => path.resolve(file))
    : (await readdir(LIMITS_DIR)).filter((name) => name.endsWith('.json')).sort().map((name) => path.join(LIMITS_DIR, name));
  if (!files.length) throw new Error(`No limits files in ${LIMITS_DIR}`);
  let broken = 0;
  for (const file of files) {
    const failures = await checkLimits(root, JSON.parse(await readFile(file, 'utf8')));
    broken += failures.length;
    console.log(`${path.basename(file)}: ${failures.length ? `${failures.length} broken` : 'ok'}`);
    for (const failure of failures) console.log(`  ${failure}`);
  }
  if (broken) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
