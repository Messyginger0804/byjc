// Checks one limits file (format: ../README.md) against a checkout and its build.
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { compressedSizes } from '../../perf/lib/static.mjs';
import { openBuild } from './build.mjs';
import { checkDockerContext, checkFiles, checkImports } from './repo.mjs';

const MODES = ['static', 'ssg', 'dynamic'];
const ENCODINGS = ['raw', 'gzip', 'brotli'];

const number = (value, at) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${at} must be a number`);
};
const string = (value, at) => {
  if (typeof value !== 'string') throw new Error(`${at} must be a string`);
};
const listOf = (value, check, at) => {
  if (!Array.isArray(value)) throw new Error(`${at} must be a list`);
  value.forEach((entry, index) => check(entry, `${at}[${index}]`));
};
const isObject = (value, at) => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${at} must be an object`);
};
// A section, or an entry of one, without a limit would check nothing and still pass.
const limited = (hasLimit, at) => {
  if (!hasLimit) throw new Error(`${at} sets no limit`);
};
const only = (object, keys, at) => {
  isObject(object, at);
  for (const key of Object.keys(object)) {
    if (!keys.includes(key)) throw new Error(`${at}: unknown key "${key}"`);
  }
};
const sizeLimit = (limit, at) => {
  only(limit, ENCODINGS, at);
  limited(Object.keys(limit).length, at);
  Object.values(limit).forEach((value) => number(value, at));
};
const eachEntry = (object, check, at) => {
  isObject(object, at);
  Object.entries(object).forEach(([key, value]) => check(value, `${at}["${key}"]`));
};
const eachLimit = (object, check, at) => {
  eachEntry(object, check, at);
  limited(Object.keys(object).length, at);
};

const SCHEMA = {
  note: () => {},
  firstLoadJs: (value, at) => eachLimit(value, sizeLimit, at),
  html: (value, at) => eachLimit(value, sizeLimit, at),
  lazyChunks: (value, at) => {
    only(value, ['maxBytes'], at);
    sizeLimit(value.maxBytes, `${at}.maxBytes`);
  },
  css: (value, at) => {
    only(value, ['maxTotalBytes'], at);
    sizeLimit(value.maxTotalBytes, `${at}.maxTotalBytes`);
  },
  fonts: (value, at) => {
    only(value, ['maxTotalBytes'], at);
    number(value.maxTotalBytes, `${at}.maxTotalBytes`);
  },
  routes: (value, at) => eachLimit(value, (rule, where) => {
    only(rule, ['mode', 'minRevalidateSeconds'], where);
    limited(rule.mode !== undefined || rule.minRevalidateSeconds !== undefined, where);
    if (rule.mode !== undefined && !MODES.includes(rule.mode)) throw new Error(`${where}.mode must be one of ${MODES.join(', ')}`);
    if (rule.minRevalidateSeconds !== undefined) {
      number(rule.minRevalidateSeconds, `${where}.minRevalidateSeconds`);
      // Every window is at least 0 s, so such a limit would only check that the route has one.
      if (rule.minRevalidateSeconds <= 0) throw new Error(`${where}.minRevalidateSeconds must be more than 0`);
    }
  }, at),
  files: (value, at) => {
    listOf(value, (rules, where) => {
      only(rules, ['name', 'dir', 'match', 'maxFileBytes', 'allow', 'maxEdgePx', 'allowEdge', 'maxTotalBytes', 'maxFiles',
        'uniqueContent', 'allowDuplicates'], where);
      if (!rules.name || !rules.dir) throw new Error(`${where} needs "name" and "dir"`);
      for (const key of ['maxFileBytes', 'maxTotalBytes', 'maxFiles', 'maxEdgePx']) {
        if (rules[key] !== undefined) number(rules[key], `${where}.${key}`);
      }
      if (rules.match !== undefined) string(rules.match, `${where}.match`);
      if (rules.allow !== undefined) eachEntry(rules.allow, number, `${where}.allow`);
      limited(['maxFileBytes', 'maxTotalBytes', 'maxFiles', 'maxEdgePx'].some((key) => rules[key] !== undefined)
        || Object.keys(rules.allow ?? {}).length || rules.uniqueContent === true, where);
    }, at);
    limited(value.length, at);
  },
  tracedPublic: (value, at) => {
    only(value, ['maxFiles', 'maxBytes'], at);
    limited(Object.keys(value).length, at);
    Object.values(value).forEach((entry) => number(entry, at));
  },
  forbiddenImports: (value, at) => {
    listOf(value, string, at);
    limited(value.length, at);
  },
  images: (value, at) => {
    only(value, ['forbiddenWidths'], at);
    listOf(value.forbiddenWidths, number, `${at}.forbiddenWidths`);
    limited(value.forbiddenWidths.length, at);
  },
  proxyMatcher: (value, at) => {
    listOf(value, (rule) => {
      only(rule, ['path', 'host', 'matches'], at);
      string(rule.path, `${at}.path`);
      if (rule.host !== undefined) string(rule.host, `${at}.host`);
    }, at);
    limited(value.length, at);
  },
  dockerContext: (value, at) => {
    only(value, ['excluded'], at);
    listOf(value.excluded ?? [], string, `${at}.excluded`);
    limited(value.excluded?.length, at);
  },
};

export function validateLimits(limits) {
  only(limits, Object.keys(SCHEMA), 'limits');
  limited(Object.keys(limits).some((key) => key !== 'note'), 'the file');
  Object.entries(limits).forEach(([key, value]) => SCHEMA[key](value, key));
}

async function sizesOf(files) {
  const total = { raw: 0, gzip: 0, brotli: 0 };
  for (const file of files) {
    const size = await compressedSizes(file);
    for (const encoding of ENCODINGS) total[encoding] += size[encoding];
  }
  return total;
}

const overSize = (what, size, limit) => Object.entries(limit)
  .filter(([encoding, max]) => size[encoding] > max)
  .map(([encoding, max]) => `${what}: ${encoding} ${size[encoding]} B is over the limit of ${max} B`);

async function checkBuild(root, limits) {
  const failures = [];
  const build = openBuild(root);
  if (limits.firstLoadJs) {
    const loads = await build.firstLoads();
    for (const [route, limit] of Object.entries(limits.firstLoadJs)) {
      const routes = route === '*' ? [...loads.keys()].sort() : [route];
      for (const name of routes) {
        if (!loads.has(name)) failures.push(`route ${name}: no first-load JS in the build`);
        else failures.push(...overSize(`first-load JS of ${name}`, await sizesOf(loads.get(name)), limit));
      }
    }
  }
  if (limits.lazyChunks) {
    for (const file of await build.lazyChunks()) {
      const name = path.relative(root, file).split(path.sep).join('/');
      failures.push(...overSize(`lazy chunk ${name}`, await sizesOf([file]), limits.lazyChunks.maxBytes));
    }
  }
  if (limits.routes) {
    const routes = await build.routes();
    for (const [name, { mode, minRevalidateSeconds }] of Object.entries(limits.routes)) {
      const route = routes.get(name);
      if (!route) {
        failures.push(`route ${name}: not in the build`);
        continue;
      }
      if (mode && MODES.indexOf(route.mode) > MODES.indexOf(mode)) {
        failures.push(`route ${name}: rendered ${route.mode}, at most ${mode} is allowed`);
      }
      if (minRevalidateSeconds !== undefined) {
        if (route.window === null) failures.push(`route ${name}: the build records no revalidation window`);
        else if (route.window < minRevalidateSeconds) {
          failures.push(`route ${name}: revalidates after ${route.window} s, the window must be at least ${minRevalidateSeconds} s`);
        }
      }
    }
  }
  for (const [route, limit] of Object.entries(limits.html ?? {})) {
    const file = await build.document(route);
    if (!file) failures.push(`document of ${route}: the build prerendered none`);
    else failures.push(...overSize(`document of ${route}`, await sizesOf([file]), limit));
  }
  if (limits.css) failures.push(...overSize('all CSS', await sizesOf(await build.staticFiles('.css')), limits.css.maxTotalBytes));
  if (limits.fonts) {
    let total = 0;
    for (const file of await build.staticFiles('.woff2')) total += (await stat(file)).size;
    if (total > limits.fonts.maxTotalBytes) failures.push(`all fonts: ${total} B is over the limit of ${limits.fonts.maxTotalBytes} B`);
  }
  if (limits.tracedPublic) {
    const traced = await build.tracedPublicFiles();
    const bytes = [...traced.values()].reduce((sum, size) => sum + size, 0);
    const { maxFiles, maxBytes } = limits.tracedPublic;
    if (traced.size > maxFiles) failures.push(`traced public files: ${traced.size} are more than ${maxFiles}`);
    if (bytes > maxBytes) failures.push(`traced public files: ${bytes} B is over the limit of ${maxBytes} B`);
  }
  if (limits.images) {
    const widths = await build.imageWidths();
    for (const width of limits.images.forbiddenWidths) {
      if (widths.includes(width)) failures.push(`the image optimizer offers the width ${width}`);
    }
  }
  if (limits.proxyMatcher) {
    const matcher = await build.proxyMatcher();
    for (const { path: url, host, matches } of limits.proxyMatcher) {
      if (matcher(url, host ?? 'www.byjc.dev') !== matches) {
        const what = `${host ?? ''}${url}`;
        failures.push(matches ? `proxy matcher does not match ${what}, and should` : `proxy matcher matches ${what}, and should not`);
      }
    }
  }
  return failures;
}

const BUILD_KEYS = ['firstLoadJs', 'lazyChunks', 'routes', 'html', 'css', 'fonts', 'tracedPublic', 'images', 'proxyMatcher'];

/** Every broken limit of one limits file, as messages. An empty list means it holds. */
export async function checkLimits(root, limits) {
  validateLimits(limits);
  const failures = BUILD_KEYS.some((key) => key in limits) ? await checkBuild(root, limits) : [];
  for (const rules of limits.files ?? []) failures.push(...await checkFiles(root, rules));
  if (limits.forbiddenImports) failures.push(...await checkImports(root, limits.forbiddenImports));
  if (limits.dockerContext) failures.push(...await checkDockerContext(root, limits.dockerContext.excluded));
  return failures;
}
