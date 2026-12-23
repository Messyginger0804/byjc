import Markdown from "react-markdown";

const allowedElements = [
    "a", "blockquote", "br", "code", "del", "em", "h1", "h2", "h3", "h4", "h5", "h6",
    "figcaption", "figure", "hr", "img", "input", "li", "ol", "p", "pre", "section", "span", "strong", "sup",
    "table", "tbody", "td", "th", "thead", "tr", "ul",
];

export function safeMarkdownUrl(url, key) {
    const value = url.trim();
    const compact = value.replace(/[\u0000-\u0020]/g, "");
    const scheme = compact.match(/^([a-z][a-z\d+.-]*):/i)?.[1]?.toLowerCase();

    if (!scheme) {
        return compact.startsWith("//") || compact.startsWith("\\\\") ? null : value;
    }

    const allowedSchemes = key === "src" ? ["http", "https"] : ["http", "https", "mailto"];
    return allowedSchemes.includes(scheme) ? value : null;
}

/**
 * Sanitized tree (markdownToHast) -> React. react-markdown applies `skipHtml`, the URL rules and the allowed elements
 * after its plugins, so it runs here on a tree that is already parsed: a plugin puts it in place of the empty source.
 * These checks therefore run on every render, also for a tree that was stored before the rules changed.
 */
export function renderSafeHast(tree, components) {
    // react-markdown changes the tree it is given.
    const useTree = () => () => structuredClone(tree);
    return Markdown({
        allowedElements,
        children: "",
        components,
        rehypePlugins: [useTree],
        skipHtml: true,
        urlTransform: safeMarkdownUrl,
    });
}

/** Both steps at once, storing nothing. The post page takes the first one from renderedMarkdown.js. */
export async function renderSafeMarkdown(source, components) {
    const { markdownToHast } = await import("./safeMarkdownHast.js");
    return renderSafeHast(await markdownToHast(source), components);
}
