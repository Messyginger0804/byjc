const LEVELS = { h1: 'one', h2: 'two', h3: 'three', h4: 'three', h5: 'three', h6: 'three' };

const textOf = (node) => (node.type === 'text' ? node.value : (node.children ?? []).map(textOf).join(''));

/**
 * Builds the table of contents from the rendered tree (renderedMarkdown), so every entry carries the id its heading
 * has on the page. Only headings of the post itself count: not those inside a quote or a list, nor the one that
 * footnotes generate, all of which sit deeper in the tree.
 */
export function computeToc(tree) {
    return tree.children
        .filter((node) => LEVELS[node.tagName])
        .map((node) => ({ level: LEVELS[node.tagName], text: textOf(node).trim(), slug: node.properties?.id }))
        .filter(({ text, slug }) => text && slug);
}
