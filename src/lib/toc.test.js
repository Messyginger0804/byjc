import GithubSlugger from 'github-slugger';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { renderSafeMarkdown } from './safeMarkdown';
import { computeToc } from './toc';

describe('computeToc', () => {
    it('lists headings with level and slug', () => {
        expect(computeToc('# One\n\ntext\n\n## Two\n### Three')).toEqual([
            { level: 'one', text: 'One', slug: 'one' },
            { level: 'two', text: 'Two', slug: 'two' },
            { level: 'three', text: 'Three', slug: 'three' },
        ]);
    });

    it('ignores # lines inside fenced code blocks', () => {
        const src = '## Real\n\n```bash\n# install deps\nnpm i\n```\n\n~~~\n# tilde\n~~~\n\n## After';
        expect(computeToc(src).map((h) => h.text)).toEqual(['Real', 'After']);
    });

    it('stays inside a longer fence until a matching close', () => {
        const src = '````md\n```\n# still code\n```\n````\n# Heading';
        expect(computeToc(src).map((h) => h.text)).toEqual(['Heading']);
    });

    it('gives duplicate headings the ids the rendered headings get', async () => {
        const src = '## Setup\n\ntext\n\n## Setup\n\n## Setup\n\n```sh\n# Setup\n```\n';
        const toc = computeToc(src);
        const html = renderToStaticMarkup(await renderSafeMarkdown(src));
        const ids = [...html.matchAll(/<h2 id="([^"]+)"/g)].map((m) => m[1]);
        expect(toc.map((h) => h.slug)).toEqual(ids);
        expect(new Set(ids).size).toBe(3);
        // Sanity: same slugger as the pipeline.
        const s = new GithubSlugger();
        expect([s.slug('Setup'), s.slug('Setup')]).toEqual(['setup', 'setup-1']);
    });
});
