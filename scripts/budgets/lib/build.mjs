// What a finished `next build` says about itself: routes, chunks, prerendered pages, traces and manifests.
import { existsSync } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';

// Next's own matcher, so host conditions are read the way the server reads them.
const { getMiddlewareRouteMatcher } = createRequire(import.meta.url)('next/dist/shared/lib/router/utils/middleware-route-matcher.js');

/** `/blogs/[[...index]]` is the page at `/blogs`; a budget keeps applying when a page moves there. */
export const routeName = (route) => route.replace(/\/\[\[\.\.\.[^\]]+\]\]$/, '') || '/';

export async function filesUnder(directory, skip = () => false) {
  if (!existsSync(directory)) return [];
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (!skip(entry.name)) files.push(...await filesUnder(full, skip));
    } else if (entry.isFile()) files.push(full);
  }
  return files.sort();
}

const relative = (root, file) => path.relative(root, file).split(path.sep).join('/');

export function openBuild(root) {
  const next = path.join(root, '.next');
  if (!existsSync(path.join(next, 'prerender-manifest.json'))) throw new Error(`No build in ${root}. Run: npm run build`);
  const json = async (file) => JSON.parse(await readFile(path.join(next, file), 'utf8'));

  /** Each route with its render mode and, for prerendered and ISR routes, its shortest window in seconds. */
  async function routes() {
    const all = Object.values(await json('app-path-routes-manifest.json'));
    const { routes: prerendered, dynamicRoutes } = await json('prerender-manifest.json');
    return new Map(all.map((route) => {
      const onDemand = dynamicRoutes[route];
      const pages = Object.entries(prerendered).filter(([page, value]) => page === route || value.srcRoute === route);
      const isStatic = !onDemand && pages.length === 1 && pages[0][0] === route;
      const windows = pages.map(([, value]) => (value.initialRevalidateSeconds === false ? Infinity : value.initialRevalidateSeconds));
      if (onDemand?.fallbackRevalidate !== undefined) {
        windows.push(onDemand.fallbackRevalidate === false ? Infinity : onDemand.fallbackRevalidate);
      }
      let mode = 'dynamic';
      if (isStatic) mode = 'static';
      else if (onDemand || pages.length) mode = 'ssg';
      return [routeName(route), { mode, window: windows.length ? Math.min(...windows) : null }];
    }));
  }

  /** Route name to the files it loads before it is interactive. */
  async function firstLoads() {
    const stats = await json('diagnostics/route-bundle-stats.json');
    return new Map(stats.map(({ route, firstLoadChunkPaths }) => [routeName(route), firstLoadChunkPaths.map((file) => path.join(root, file))]));
  }

  const staticFiles = async (extension) => (await filesUnder(path.join(next, 'static'))).filter((file) => file.endsWith(extension));

  async function lazyChunks() {
    const first = new Set([...(await firstLoads()).values()].flat());
    const { polyfillFiles = [], lowPriorityFiles = [] } = await json('build-manifest.json');
    for (const file of [...polyfillFiles, ...lowPriorityFiles]) first.add(path.join(next, file));
    return (await staticFiles('.js')).filter((file) => !first.has(file));
  }

  /** The prerendered document of a route, or null. */
  async function document(route) {
    for (const [page, value] of Object.entries((await json('prerender-manifest.json')).routes)) {
      if (routeName(page) !== route && routeName(value.srcRoute ?? page) !== route) continue;
      const file = path.join(next, 'server/app', `${page === '/' ? 'index' : page.slice(1)}.html`);
      if (existsSync(file)) return file;
    }
    return null;
  }

  /** Files under public/ that the server's file traces pull into the functions. */
  async function tracedPublicFiles() {
    const traces = [
      ...(await filesUnder(next, (name) => ['standalone', 'static', 'cache', 'dev'].includes(name))),
    ].filter((file) => file.endsWith('.nft.json'));
    const found = new Map();
    for (const trace of traces) {
      for (const entry of JSON.parse(await readFile(trace, 'utf8')).files) {
        const file = path.resolve(path.dirname(trace), entry);
        if (relative(root, file).startsWith('public/') && existsSync(file)) found.set(file, (await stat(file)).size);
      }
    }
    return found;
  }

  return {
    routes,
    firstLoads,
    lazyChunks,
    document,
    staticFiles,
    tracedPublicFiles,
    imageWidths: async () => {
      const { images } = await json('images-manifest.json');
      return [...images.deviceSizes, ...images.imageSizes];
    },
    /** Whether the proxy runs for a path on a host. */
    proxyMatcher: async () => {
      const file = 'server/functions-config-manifest.json';
      const matchers = existsSync(path.join(next, file)) ? (await json(file)).functions['/_middleware']?.matchers : null;
      const matches = getMiddlewareRouteMatcher(matchers ?? []);
      return (url, host) => matches(url, { headers: { host } }, {});
    },
  };
}
