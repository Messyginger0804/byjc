// Markdown -> sanitized HTML tree (hast). This module loads the parser and the highlighter, so nothing that renders a
// stored tree may import it statically. src/lib/renderedMarkdown.js stores what it returns.
//
// The text of this file is part of PIPELINE_VERSION in renderedMarkdown.js: after any change here the unit test names
// the new value, and trees stored by the old code are no longer read.
import rehypeAutolinkHeadings from "rehype-autolink-headings";
import rehypePrettyCode from "rehype-pretty-code";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import rehypeSlug from "rehype-slug";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { getSingletonHighlighter } from "shiki";
import { unified } from "unified";

// By default Shiki gives up on a line after half a second and leaves the rest of it plain, which a cold start on a
// busy machine can reach. The result is stored, so it gets more time.
const TOKENIZE_TIME_LIMIT_MS = 5000;

async function getHighlighter(options) {
    // Shiki knows the language of `env` fences as `dotenv` only.
    const highlighter = await getSingletonHighlighter({ ...options, langAlias: { env: "dotenv" } });
    return {
        ...highlighter,
        codeToHtml: (code, codeOptions) => highlighter.codeToHtml(code, { tokenizeTimeLimit: TOKENIZE_TIME_LIMIT_MS, ...codeOptions }),
    };
}

const codeOptions = { theme: "github-dark", grid: false, getHighlighter };

// Raw HTML becomes `raw` nodes here (as react-markdown does it), which the sanitizer drops. Everything the sanitizer
// has not seen comes from the plugins after it, not from the post.
const processor = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkRehype, { allowDangerousHtml: true })
    // remark-rehype already prefixes footnote ids with `user-content-`;
    // an empty clobber prefix stops sanitize doubling it and breaking links.
    .use(rehypeSanitize, { ...defaultSchema, clobberPrefix: "" })
    .use(rehypeSlug)
    .use(rehypeAutolinkHeadings, { behavior: "append" })
    .use(rehypePrettyCode, codeOptions)
    .freeze();

// Source positions and plugin data are more than half of the tree, and rendering uses neither.
function compact({ type, tagName, properties, value, children }) {
    return { type, tagName, properties, value, children: children?.map(compact) };
}

/**
 * The tree is not ready to be shown: the URL rules and the list of allowed elements are applied by renderSafeHast in
 * safeMarkdown.js, on every render.
 */
export async function markdownToHast(source) {
    const tree = await processor.run(processor.parse(source));
    // Through JSON, so that a new tree is exactly what a stored one will be.
    return JSON.parse(JSON.stringify(compact(tree)));
}
