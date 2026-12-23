import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checkLimits, validateLimits } from './check.mjs';

// A miniature finished build: two routes, one first-load chunk each, one lazy chunk and a few assets.
let root;
const write = (file, content) => {
  mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  writeFileSync(path.join(root, file), typeof content === 'string' || Buffer.isBuffer(content) ? content : JSON.stringify(content));
};

beforeAll(async () => {
  root = mkdtempSync(path.join(tmpdir(), 'budgets-'));
  write('.next/diagnostics/route-bundle-stats.json', [
    { route: '/', firstLoadChunkPaths: ['.next/static/chunks/main.js', '.next/static/chunks/home.js'] },
    { route: '/list/[[...index]]', firstLoadChunkPaths: ['.next/static/chunks/main.js'] },
  ]);
  write('.next/static/chunks/main.js', randomBytes(1000));
  write('.next/static/chunks/home.js', randomBytes(500));
  write('.next/static/chunks/lazy.js', randomBytes(40_000)); // the planted oversize chunk
  write('.next/static/chunks/polyfill.js', randomBytes(90_000));
  write('.next/static/chunks/site.css', 'a{color:red}'.repeat(10));
  write('.next/static/media/font.woff2', randomBytes(3000));
  write('.next/build-manifest.json', { polyfillFiles: ['static/chunks/polyfill.js'], lowPriorityFiles: [] });
  write('.next/app-path-routes-manifest.json', {
    '/page': '/', '/list/[[...index]]/page': '/list/[[...index]]', '/live/page': '/live', '/post/[slug]/page': '/post/[slug]',
  });
  write('.next/prerender-manifest.json', {
    routes: { '/': { initialRevalidateSeconds: 300, srcRoute: '/' } },
    dynamicRoutes: { '/post/[slug]': { fallback: null }, '/list/[[...index]]': { fallback: null, fallbackRevalidate: 86400 } },
  });
  write('.next/server/app/index.html', '<p>home</p>'.repeat(100));
  write('.next/server/app/page.js.nft.json', { files: ['../../../public/photo.png', '../../../node_modules/x.js'] });
  write('.next/images-manifest.json', { images: { deviceSizes: [640, 2048], imageSizes: [64] } });
  write('.next/server/functions-config-manifest.json', {
    functions: {
      '/_middleware': {
        matchers: [
          { regexp: '^\\/admin(?:\\/.*)?$' },
          { regexp: '^\\/(?:notes)?$', has: [{ type: 'host', value: '(blogs|github)\\.[^.]+\\..+' }] },
        ],
      },
    },
  });
  write('public/photo.png', await sharp({ create: { width: 2400, height: 10, channels: 3, background: '#000' } }).png().toBuffer());
  write('public/big.bin', randomBytes(1_000_000)); // the planted 1 MB file
  write('public/copy.bin', 'same');
  write('public/nested/copy.bin', 'same');
  write('src/app/page.js', "import { motion } from 'motion/react';\nconst later = () => import('three');\n// import 'commented-out';\n");
  write('src/app/page.test.js', "import 'only-in-tests';\n");
  write('.dockerignore', '*\n!src\n!public\n**/.env*\n');
});

afterAll(() => rmSync(root, { recursive: true, force: true }));

const failures = (limits) => checkLimits(root, limits);

describe('chunks and routes', () => {
  it('reports the planted oversize lazy chunk and not the legacy polyfill file', async () => {
    await expect(failures({ lazyChunks: { maxBytes: { raw: 20_000 } } })).resolves.toEqual([
      'lazy chunk .next/static/chunks/lazy.js: raw 40000 B is over the limit of 20000 B',
    ]);
    await expect(failures({ lazyChunks: { maxBytes: { raw: 40_000 } } })).resolves.toEqual([]);
  });

  it('adds up the first load of a route, and of every route for "*"', async () => {
    await expect(failures({ firstLoadJs: { '/': { raw: 1500 }, '/list': { raw: 1000 } } })).resolves.toEqual([]);
    await expect(failures({ firstLoadJs: { '*': { raw: 1400 } } })).resolves.toEqual([
      'first-load JS of /: raw 1500 B is over the limit of 1400 B',
    ]);
  });

  it('reports the planted dynamic route where a prerendered one is required', async () => {
    await expect(failures({ routes: { '/live': { mode: 'static' }, '/post/[slug]': { mode: 'ssg' } } })).resolves.toEqual([
      'route /live: rendered dynamic, at most static is allowed',
    ]);
    await expect(failures({ routes: { '/live': { mode: 'dynamic' }, '/': { mode: 'ssg' } } })).resolves.toEqual([]);
  });

  it('checks the revalidation window, and fails when the build records none', async () => {
    await expect(failures({ routes: { '/': { minRevalidateSeconds: 300 }, '/list': { minRevalidateSeconds: 86400 } } }))
      .resolves.toEqual([]);
    await expect(failures({ routes: { '/': { minRevalidateSeconds: 301 }, '/post/[slug]': { minRevalidateSeconds: 1 } } }))
      .resolves.toEqual([
        'route /: revalidates after 300 s, the window must be at least 301 s',
        'route /post/[slug]: the build records no revalidation window',
      ]);
  });

  it('fails on a route the build does not have', async () => {
    await expect(failures({ routes: { '/gone': { mode: 'static' } }, html: { '/live': { raw: 1 } } })).resolves.toEqual([
      'route /gone: not in the build',
      'document of /live: the build prerendered none',
    ]);
  });

  it('limits prerendered documents, CSS and fonts', async () => {
    await expect(failures({ html: { '/': { raw: 1100 } }, css: { maxTotalBytes: { raw: 120 } }, fonts: { maxTotalBytes: 3000 } }))
      .resolves.toEqual([]);
    await expect(failures({ html: { '/': { raw: 1099 } }, css: { maxTotalBytes: { raw: 119 } }, fonts: { maxTotalBytes: 2999 } }))
      .resolves.toEqual([
        'document of /: raw 1100 B is over the limit of 1099 B',
        'all CSS: raw 120 B is over the limit of 119 B',
        'all fonts: 3000 B is over the limit of 2999 B',
      ]);
  });
});

describe('files', () => {
  const entry = (rules) => ({ files: [{ name: 'public', dir: 'public', ...rules }] });

  it('reports the planted 1 MB file unless it has its own allowance', async () => {
    await expect(failures(entry({ maxFileBytes: 300_000 }))).resolves.toEqual([
      'public: public/big.bin is 1000000 B, over the limit of 300000 B',
    ]);
    await expect(failures(entry({ maxFileBytes: 300_000, allow: { 'public/big.bin': 1_000_000 } }))).resolves.toEqual([]);
    await expect(failures(entry({ maxFileBytes: 2_000_000, allow: { 'public/removed.bin': 1 } }))).resolves.toEqual([
      'public: allow names public/removed.bin, which is not there',
    ]);
  });

  it('limits the longest image edge', async () => {
    await expect(failures(entry({ match: '\\.png$', maxEdgePx: 1920 }))).resolves.toEqual([
      'public: public/photo.png is 2400 x 10 px, over the edge limit of 1920 px',
    ]);
    await expect(failures(entry({ maxEdgePx: 1920, allowEdge: ['public/photo.png'] }))).resolves.toEqual([]);
  });

  it('limits the total and the count of the matched files', async () => {
    await expect(failures(entry({ match: '\\.bin$', maxTotalBytes: 1_000_000, maxFiles: 2 }))).resolves.toEqual([
      'public: 3 files are more than 2',
      'public: 1000008 B in total is over the limit of 1000000 B',
    ]);
  });

  it('reports files with the same bytes unless they are listed together', async () => {
    await expect(failures(entry({ uniqueContent: true }))).resolves.toEqual([
      'public: the same bytes are in public/copy.bin, public/nested/copy.bin',
    ]);
    await expect(failures(entry({ uniqueContent: true, allowDuplicates: [['public/nested/copy.bin', 'public/copy.bin']] })))
      .resolves.toEqual([]);
  });
});

describe('server and source', () => {
  it('counts the public files that server functions carry', async () => {
    await expect(failures({ tracedPublic: { maxFiles: 0, maxBytes: 0 } })).resolves.toEqual([
      'traced public files: 1 are more than 0',
      expect.stringMatching(/^traced public files: \d+ B is over the limit of 0 B$/),
    ]);
  });

  it('reports forbidden imports in source files, not in tests or comments', async () => {
    await expect(failures({ forbiddenImports: ['motion', 'three', 'only-in-tests', 'commented-out', 'mot'] })).resolves.toEqual([
      'forbidden import of motion in src/app/page.js',
      'forbidden import of three in src/app/page.js',
    ]);
  });

  it('reports image widths, matcher paths and Docker context paths', async () => {
    await expect(failures({
      images: { forbiddenWidths: [2048, 3840] },
      proxyMatcher: [{ path: '/admin/comments', matches: true }, { path: '/blogs', matches: true }],
      dockerContext: { excluded: ['.env.local', 'src/.env', 'notes.txt', 'src/app/page.js'] },
    })).resolves.toEqual([
      'the image optimizer offers the width 2048',
      'proxy matcher does not match /blogs, and should',
      'Docker build context includes src/app/page.js',
    ]);
  });

  it('matches a path for the host it names, as the server would', async () => {
    await expect(failures({
      proxyMatcher: [
        { path: '/notes', matches: false },
        { path: '/notes', host: 'blogs.byjc.dev', matches: true },
        { path: '/', host: 'GitHub.byjc.dev:3000', matches: true },
        { path: '/', host: 'byjc.dev', matches: false },
        { path: '/admin', host: 'byjc.dev', matches: true },
      ],
    })).resolves.toEqual([]);
    await expect(failures({
      proxyMatcher: [{ path: '/notes', host: 'blogs.byjc.dev', matches: false }, { path: '/notes', host: 'www.byjc.dev', matches: true }],
    })).resolves.toEqual([
      'proxy matcher matches blogs.byjc.dev/notes, and should not',
      'proxy matcher does not match www.byjc.dev/notes, and should',
    ]);
  });
});

describe('validateLimits', () => {
  it.each([
    ['an unknown key', { firstLoadJS: {} }, /unknown key "firstLoadJS"/],
    ['an unknown file rule', { files: [{ name: 'a', dir: 'public', maxBytes: 1 }] }, /unknown key "maxBytes"/],
    ['a misspelt size', { html: { '/': { gz: 1 } } }, /unknown key "gz"/],
    ['a size that is not a number', { html: { '/': { raw: '1' } } }, /number/],
    ['a misspelt mode', { routes: { '/': { mode: 'isr' } } }, /mode/],
    // A value of the wrong type compares as false or matches nothing, so the check would pass without looking.
    ...['maxFileBytes', 'maxTotalBytes', 'maxFiles', 'maxEdgePx'].map((key) => [
      `a ${key} that is not a number`, { files: [{ name: 'a', dir: 'public', [key]: '300kB' }] }, new RegExp(`${key} must be a number`),
    ]),
    ['an allowance that is not a number', { files: [{ name: 'a', dir: 'public', allow: { 'public/a': '1MB' } }] }, /allow\["public\/a"\] must be a number/],
    ['a match that is not a string', { files: [{ name: 'a', dir: 'public', match: 5 }] }, /match must be a string/],
    ['forbidden imports that are not a list', { forbiddenImports: 'motion' }, /forbiddenImports must be a list/],
    ['a forbidden import that is not a string', { forbiddenImports: [['motion']] }, /forbiddenImports\[0\] must be a string/],
    ['forbidden widths that are not a list', { images: { forbiddenWidths: '2048' } }, /forbiddenWidths must be a list/],
    ['a forbidden width that is not a number', { images: { forbiddenWidths: ['2048'] } }, /forbiddenWidths\[0\] must be a number/],
    ['a matcher rule without a path', { proxyMatcher: [{ matches: false }] }, /path must be a string/],
    ['a matcher host that is not a string', { proxyMatcher: [{ path: '/', host: 5, matches: false }] }, /host must be a string/],
    ['routes that are not an object', { routes: 5 }, /routes must be an object/],
    ['first loads that are not an object', { firstLoadJs: 5 }, /firstLoadJs must be an object/],
    ['documents that are not an object', { html: 5 }, /html must be an object/],
    ['a window of 0 s, which limits nothing', { routes: { '/': { minRevalidateSeconds: 0 } } }, /minRevalidateSeconds must be more than 0/],
  ])('rejects %s', (_name, limits, message) => {
    expect(() => validateLimits(limits)).toThrow(message);
  });

  it.each([
    ['nothing', {}],
    ['only a note', { note: 'why' }],
  ])('rejects a limits file that holds %s', (_name, limits) => {
    expect(() => validateLimits(limits)).toThrow('the file sets no limit');
  });

  // A section without a limit would check nothing and still pass.
  it.each([
    ['firstLoadJs', { firstLoadJs: {} }],
    ['firstLoadJs["/"]', { firstLoadJs: { '/': {} } }],
    ['html', { html: {} }],
    ['html["/"]', { html: { '/': {} } }],
    ['lazyChunks.maxBytes', { lazyChunks: { maxBytes: {} } }],
    ['css.maxTotalBytes', { css: { maxTotalBytes: {} } }],
    ['routes', { routes: {} }],
    ['routes["/"]', { routes: { '/': {} } }],
    ['files', { files: [] }],
    ['files[0]', { files: [{ name: 'a', dir: 'public', match: 'x', allow: {}, uniqueContent: false }] }],
    ['tracedPublic', { tracedPublic: {} }],
    ['forbiddenImports', { forbiddenImports: [] }],
    ['images', { images: { forbiddenWidths: [] } }],
    ['proxyMatcher', { proxyMatcher: [] }],
    ['dockerContext', { dockerContext: {} }],
    ['dockerContext', { dockerContext: { excluded: [] } }],
  ])('rejects %s when it sets no limit', (section, limits) => {
    expect(() => validateLimits(limits)).toThrow(`${section} sets no limit`);
  });
});
