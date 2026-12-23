import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
// Provides the global AsyncLocalStorage that the cache code expects.
import 'next/dist/server/node-environment-baseline.js';
import { IncrementalCache } from 'next/dist/server/lib/incremental-cache/index.js';

const loaded = vi.hoisted(() => ({ pipeline: 0 }));
vi.mock('./safeMarkdownHast.js', async (original) => {
    loaded.pipeline += 1;
    return original();
});

import RenderMdx from '@/components/Blog/RenderMdx';
import { PIPELINE_VERSION, renderedMarkdown } from './renderedMarkdown';

// The real data cache of Next.js, in memory. The production path: stored tree, then the page's component.
beforeAll(() => {
    globalThis.__incrementalCache = new IncrementalCache({
        dev: false,
        minimalMode: false,
        flushToDisk: false,
        requestHeaders: {},
        serverDistDir: '/nonexistent',
        maxMemoryCacheSize: 10 * 1024 * 1024,
        fs: { existsSync: () => false, readFile: async () => { throw new Error('no file'); }, stat: async () => { throw new Error('no file'); } },
        previewProps: { previewModeId: 'test' }, // any value: a missing one looks like an on-demand revalidation
        prerenderManifest: { version: 4, routes: {}, dynamicRoutes: {}, notFoundRoutes: [] },
    });
});
afterAll(() => { delete globalThis.__incrementalCache; });

const page = async (source) => renderToStaticMarkup(<RenderMdx content={await renderedMarkdown(source)} />);

describe('the stored tree', () => {
    beforeEach(() => {
        vi.resetModules();
        loaded.pipeline = 0;
    });
    const freshPage = async (source) => {
        const [{ default: Component }, { renderedMarkdown: read }] = await Promise.all([import('@/components/Blog/RenderMdx'), import('./renderedMarkdown')]);
        return renderToStaticMarkup(<Component content={await read(source)} />);
    };

    it('gives the same page, and does not load the parser or the highlighter for it', async () => {
        const source = '## Stored\n\n```js\nconst a = 1;\n```\n\n![x](/blog-images/github.jpeg) [l](https://ok.test/)';
        const first = await freshPage(source);
        expect(loaded.pipeline).toBe(1);
        vi.resetModules();
        const second = await freshPage(source);
        expect(second).toBe(first);
        expect(second).toMatch(/<span style="color:#/);
        expect(loaded.pipeline).toBe(1);
    });

    it('belongs to one text: two posts never share it, and an edit makes a new one', async () => {
        expect(await freshPage('Post one')).toContain('Post one');
        expect(await freshPage('Post two')).toContain('Post two');
        expect(await freshPage('Post one, edited')).toContain('Post one, edited');
        expect(await freshPage('Post one')).not.toContain('edited');
    });

    it('is stored under the version of the pipeline and the hash of the text', async () => {
        const key = vi.spyOn(globalThis.__incrementalCache, 'generateSimpleCacheKey');
        try {
            await renderedMarkdown('Keyed');
            const hash = createHash('sha256').update('Keyed').digest('hex');
            expect(key.mock.calls.map(([text]) => text)).toEqual([expect.stringContaining(`rendered-markdown,${PIPELINE_VERSION},${hash}`)]);
        } finally {
            key.mockRestore();
        }
    });
});

// Each is rendered twice: with a new tree and with the stored one.
describe.each(['new', 'stored'])('what a post cannot put on the page (%s tree)', (state) => {
    const render = async (source) => {
        const salted = `${state} ${source}`;
        if (state === 'stored') await page(salted);
        return page(salted);
    };

    it('scripts, event attributes, styles, frames, comments', async () => {
        const html = await render([
            'text<script>alert(1)</script>', '<script>\nalert(2)\n</script>', '<img src="x" onerror="alert(3)">',
            '<a href="/x" onclick="alert(4)">t</a>', '<iframe src="https://evil.test"></iframe>', '<style>p{color:red}</style>',
            '<svg onload="alert(5)"><script>alert(6)</script></svg>', '<!-- hidden -->', '<div style="position:fixed">\n\n**bold**\n\n</div>',
        ].join('\n\n'));
        expect(html).not.toMatch(/<(script|iframe|style|svg|img)|onerror|onclick|onload|hidden|position|evil\.test/);
        expect(html).toContain('<strong>bold</strong>');
    });

    it('links and images with a scripting, data or protocol-relative address', async () => {
        const html = await render([
            '[a](javascript:alert(1)) [b](JaVaScRiPt:alert(1)) [c](data:text/html,x) [d](//evil.test/x)',
            '![a](javascript:alert(1)) ![b](data:image/svg+xml,x) ![c](//evil.test/i.png) ![d](mailto:a@b.test)',
            '[ok](https://ok.test/) [local](/local) [mail](mailto:a@b.test)',
        ].join('\n\n'));
        expect(html).not.toMatch(/javascript:|data:(text|image)|evil\.test/i);
        expect([...html.matchAll(/ href="([^"]*)"/g)].map(([, url]) => url)).toEqual(['https://ok.test/', '/local', 'mailto:a@b.test']);
        expect(html.match(/<img[^>]*mailto/)).toBeNull();
    });
});

it('applies the element list and the URL rules to the stored tree, whatever is in it', () => {
    const element = (tagName, properties, children = []) => ({ type: 'element', tagName, properties, children });
    const tree = { type: 'root', children: [
        element('p', {}, [{ type: 'text', value: 'kept' }]),
        element('iframe', { src: 'https://evil.test/' }),
        element('div', {}, [{ type: 'text', value: 'not in the list' }]),
        element('a', { href: 'javascript:alert(1)' }, [{ type: 'text', value: 'link' }]),
        element('a', { href: '//evil.test/' }, [{ type: 'text', value: 'other link' }]),
        { type: 'raw', value: '<script>alert(1)</script>' },
    ] };
    const before = structuredClone(tree);
    const html = renderToStaticMarkup(<RenderMdx content={tree} />);
    expect(html).toMatch(/>(?:<p>kept<\/p>)<a>link<\/a><a>other link<\/a><\/div>$/);
    expect(tree).toEqual(before);
});

it('converts legacy <Image> tags to images', async () => {
    const html = await page('<Image src="/blog-images/github.jpeg" alt="A [cat]" />');
    expect(html).toMatch(/<img[^>]*alt="A \[cat\]"/);
    expect(await page('<Image src="javascript:alert(1)" alt="x" />')).not.toContain('javascript:');
});

/** Everything the pipeline module is made of: its own text and the locked version of each package it can reach. */
function pipelineVersion() {
    const source = readFileSync(new URL('./safeMarkdownHast.js', import.meta.url), 'utf8');
    const { packages } = JSON.parse(readFileSync(new URL('../../package-lock.json', import.meta.url), 'utf8'));
    // Node's lookup: the nearest node_modules directory above the package that asks.
    const locate = (name, from) => {
        for (let base = from; ; base = base.slice(0, Math.max(0, base.lastIndexOf('/node_modules/')))) {
            const place = `${base ? `${base}/` : ''}node_modules/${name}`;
            if (packages[place]) return place;
            if (!base) return null;
        }
    };
    const found = new Map();
    const visit = (name, from) => {
        const place = locate(name, from);
        if (!place || name.startsWith('@types/') || found.has(place)) return;
        found.set(place, packages[place].version);
        for (const dependency of Object.keys({ ...packages[place].dependencies, ...packages[place].peerDependencies })) visit(dependency, place);
    };
    for (const [, name] of source.matchAll(/ from "([^".][^"]*)";/g)) visit(name, '');
    const versions = [...found].map(([place, version]) => `${place}@${version}`).sort();
    return { versions, hash: createHash('sha256').update([source, ...versions].join('\n')).digest('hex').slice(0, 16) };
}

describe('PIPELINE_VERSION', () => {
    it('covers the sanitizer, the parser and the highlighter', () => {
        const names = pipelineVersion().versions.join(' ');
        for (const name of ['hast-util-sanitize', 'micromark', 'rehype-pretty-code', '@shikijs/core', '@shikijs/langs', '@shikijs/themes']) {
            expect(names).toContain(`node_modules/${name}@`);
        }
    });

    it('is the one of the installed pipeline', () => {
        expect(PIPELINE_VERSION, 'The pipeline changed (its file or a package): put the expected value into renderedMarkdown.js').toBe(pipelineVersion().hash);
    });
});
