import GithubSlugger from 'github-slugger';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { renderSafeMarkdown } from './safeMarkdown';
import { markdownToHast } from './safeMarkdownHast';
import { computeToc } from './toc';

const tocOf = async (source) => computeToc(await markdownToHast(source));

describe('computeToc', () => {
    it('lists headings with level and slug', async () => {
        expect(await tocOf('# One\n\ntext\n\n## Two\n### Three')).toEqual([
            { level: 'one', text: 'One', slug: 'one' },
            { level: 'two', text: 'Two', slug: 'two' },
            { level: 'three', text: 'Three', slug: 'three' },
        ]);
    });

    it('ignores # lines inside fenced code blocks', async () => {
        const src = '## Real\n\n```bash\n# install deps\nnpm i\n```\n\n~~~\n# tilde\n~~~\n\n## After';
        expect((await tocOf(src)).map((h) => h.text)).toEqual(['Real', 'After']);
    });

    it('stays inside a longer fence until a matching close', async () => {
        const src = '````md\n```\n# still code\n```\n````\n# Heading';
        expect((await tocOf(src)).map((h) => h.text)).toEqual(['Heading']);
    });

    it('gives duplicate headings the ids the rendered headings get', async () => {
        const src = '## Setup\n\ntext\n\n## Setup\n\n## Setup\n\n```sh\n# Setup\n```\n';
        const toc = await tocOf(src);
        const html = renderToStaticMarkup(await renderSafeMarkdown(src));
        const ids = [...html.matchAll(/<h2 id="([^"]+)"/g)].map((m) => m[1]);
        expect(toc.map((h) => h.slug)).toEqual(ids);
        expect(new Set(ids).size).toBe(3);
        // Sanity: same slugger as the pipeline.
        const s = new GithubSlugger();
        expect([s.slug('Setup'), s.slug('Setup')]).toEqual(['setup', 'setup-1']);
    });

    it('shows the text of a heading without its markup, and links to its id', async () => {
        expect(await tocOf('## What is [Vercel](https://vercel.com/)?\n\n### `a` *b* **c**')).toEqual([
            { level: 'two', text: 'What is Vercel?', slug: 'what-is-vercel' },
            { level: 'three', text: 'a b c', slug: 'a-b-c' },
        ]);
    });

    it('lists underlined headings, and leaves out quoted, listed, empty and footnote headings', async () => {
        const src = 'One\n===\n\nTwo\n---\n\n> # Quoted\n\n- # Listed\n\n##\n\nText[^1]\n\n[^1]: Note.';
        expect((await tocOf(src)).map((h) => h.text)).toEqual(['One', 'Two']);
    });

    it('is empty for an empty post', async () => {
        expect(await tocOf('')).toEqual([]);
    });
});
