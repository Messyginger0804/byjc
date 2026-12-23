// Budgets on the checkout itself: asset files, source imports and the Docker build context.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { filesUnder } from './build.mjs';

const RASTER = /\.(png|jpe?g|webp|avif|gif)$/i;
const SOURCE = /\.(js|jsx|mjs|ts|tsx)$/;
const TEST_FILE = /\.test\.[a-z]+$|\/__tests__\//;
// `from 'x'`, `import 'x'`, `import('x')` and `require('x')`.
const IMPORT = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)['"]([^'"\n]+)['"]/g;

const relative = (root, file) => path.relative(root, file).split(path.sep).join('/');

export async function checkFiles(root, rules) {
  const { name, dir, match, maxFileBytes, allow = {}, maxEdgePx, allowEdge = [], maxTotalBytes, maxFiles, uniqueContent, allowDuplicates = [] } = rules;
  const failures = [];
  const fail = (message) => failures.push(`${name}: ${message}`);
  if (!existsSync(path.join(root, dir))) return [`${name}: the directory ${dir} is not there`];
  const pattern = match ? new RegExp(match, 'i') : null;
  const files = [];
  for (const file of await filesUnder(path.join(root, dir))) {
    const short = relative(root, file);
    if (!pattern || pattern.test(short)) files.push({ short, file, bytes: (await stat(file)).size });
  }
  for (const [key, list] of [['allow', Object.keys(allow)], ['allowEdge', allowEdge]]) {
    for (const listed of list) {
      if (!files.some((entry) => entry.short === listed)) fail(`${key} names ${listed}, which is not there`);
    }
  }
  const byContent = new Map();
  for (const { short, file, bytes } of files) {
    const limit = allow[short] ?? maxFileBytes;
    if (limit !== undefined && bytes > limit) fail(`${short} is ${bytes} B, over the limit of ${limit} B`);
    if (maxEdgePx !== undefined && RASTER.test(short) && !allowEdge.includes(short)) {
      const size = await sharp(file).metadata().catch(() => null);
      if (!size) fail(`${short} is not a readable image`);
      else if (Math.max(size.width, size.height) > maxEdgePx) {
        fail(`${short} is ${size.width} x ${size.height} px, over the edge limit of ${maxEdgePx} px`);
      }
    }
    if (uniqueContent) {
      const hash = createHash('sha256').update(await readFile(file)).digest('hex');
      byContent.set(hash, [...(byContent.get(hash) ?? []), short]);
    }
  }
  for (const same of byContent.values()) {
    if (same.length > 1 && !allowDuplicates.some((group) => same.every((file) => group.includes(file)))) {
      fail(`the same bytes are in ${same.join(', ')}`);
    }
  }
  const total = files.reduce((sum, entry) => sum + entry.bytes, 0);
  if (maxFiles !== undefined && files.length > maxFiles) fail(`${files.length} files are more than ${maxFiles}`);
  if (maxTotalBytes !== undefined && total > maxTotalBytes) fail(`${total} B in total is over the limit of ${maxTotalBytes} B`);
  return failures;
}

export async function checkImports(root, forbidden) {
  const failures = [];
  for (const file of await filesUnder(path.join(root, 'src'))) {
    const short = relative(root, file);
    if (!SOURCE.test(short) || TEST_FILE.test(short)) continue;
    const code = (await readFile(file, 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    const imported = [...code.matchAll(IMPORT)].map((found) => found[1]);
    for (const banned of forbidden) {
      if (imported.some((from) => from === banned || from.startsWith(`${banned}/`))) failures.push(`forbidden import of ${banned} in ${short}`);
    }
  }
  return failures;
}

function ignoreRules(text) {
  return text.split('\n').map((line) => line.trim()).filter((line) => line && !line.startsWith('#')).map((line) => {
    const include = line.startsWith('!');
    const glob = line.slice(include ? 1 : 0).replace(/^\/+|\/+$/g, '');
    const source = glob.replace(/[.+^${}()|[\]\\]/g, '\\$&')
      .replace(/\*\*\/|\*\*|\*|\?/g, (token) => ({ '**/': '(?:.*/)?', '**': '.*', '*': '[^/]*', '?': '[^/]' })[token]);
    return { include, pattern: new RegExp(`^${source}$`) };
  });
}

/** As Docker reads .dockerignore: the last rule matching the path or one of its directories decides. */
export function isIgnored(text, file) {
  const parts = file.split('/');
  const paths = parts.map((_, index) => parts.slice(0, index + 1).join('/'));
  const last = ignoreRules(text).filter((rule) => paths.some((entry) => rule.pattern.test(entry))).at(-1);
  return Boolean(last) && !last.include;
}

export async function checkDockerContext(root, paths) {
  const file = path.join(root, '.dockerignore');
  const text = existsSync(file) ? await readFile(file, 'utf8') : '';
  return paths.filter((entry) => !isIgnored(text, entry)).map((entry) => `Docker build context includes ${entry}`);
}
