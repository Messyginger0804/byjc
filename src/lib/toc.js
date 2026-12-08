import GithubSlugger from 'github-slugger';

const LEVELS = { 1: 'one', 2: 'two' };
const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const HEADING = /^(#{1,6})\s+(.+)$/;

// Builds the table of contents from the headings the renderer will produce.
// Lines inside fenced code blocks are not headings, and the slugger is used in
// document order exactly like rehype-slug, so repeated headings get -1, -2 ids.
export function computeToc(rawContent) {
    const slugger = new GithubSlugger();
    const toc = [];
    let fence = null;

    for (const line of String(rawContent ?? '').split(/\r?\n/)) {
        const marker = line.match(FENCE)?.[1];
        if (fence) {
            if (marker && marker[0] === fence.char && marker.length >= fence.length && line.trim() === marker) fence = null;
            continue;
        }
        if (marker) {
            fence = { char: marker[0], length: marker.length };
            continue;
        }
        const heading = line.match(HEADING);
        if (heading) {
            toc.push({
                level: LEVELS[heading[1].length] || 'three',
                text: heading[2],
                slug: slugger.slug(heading[2]),
            });
        }
    }
    return toc;
}
