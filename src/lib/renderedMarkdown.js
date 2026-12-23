import { createHash } from 'node:crypto';
import { unstable_cache } from 'next/cache';

/**
 * Names the code that made a stored tree: a hash of safeMarkdownHast.js and of the installed version of every package
 * behind it. A stored tree outlives deployments, so without this an update of the sanitizer or the highlighter would
 * not reach the posts that are stored already. renderedMarkdown.test.js fails when the value is out of date and prints
 * the expected one.
 */
export const PIPELINE_VERSION = '0f47266980cd2de1';

// Legacy MDX posts used <Image src="..." alt="..." />; convert to Markdown images
// (JSX stays disabled, so the sanitizer never sees raw HTML).
function normalizeLegacyImages(source) {
    return source.replace(/<Image\b([^>]*?)\/?>/g, (match, attrs) => {
        const attr = (name) => attrs.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|\\{\\s*["']([^"']*)["']\\s*\\})`));
        const pick = (m) => (m ? (m[1] ?? m[2] ?? m[3] ?? '') : '');
        const src = pick(attr('src')).trim();
        if (!src) return match;
        const alt = pick(attr('alt')).replace(/[[\]\\]/g, '\\$&');
        const url = src.replace(/[\s()]/g, (c) => encodeURIComponent(c));
        return `![${alt}](${url})`;
    });
}

/**
 * The sanitized tree of a post's Markdown, for renderSafeHast and computeToc. It is stored without a time limit and
 * without a tag, because the key holds everything it depends on: the text and the code. The parser and the highlighter
 * are loaded only when a tree is missing.
 */
export function renderedMarkdown(source) {
    const markdown = normalizeLegacyImages(source ?? '');
    const contentHash = createHash('sha256').update(markdown).digest('hex');
    return unstable_cache(
        async () => (await import('./safeMarkdownHast.js')).markdownToHast(markdown),
        ['rendered-markdown', PIPELINE_VERSION, contentHash],
    )();
}
