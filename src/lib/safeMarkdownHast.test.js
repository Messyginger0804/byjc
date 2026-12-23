import { expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => []);
vi.mock('shiki', async (original) => {
    const shiki = await original();
    return { ...shiki, getSingletonHighlighter: async (options) => {
        const highlighter = await shiki.getSingletonHighlighter(options);
        return { ...highlighter, codeToHtml: (code, codeOptions) => { calls.push(codeOptions); return highlighter.codeToHtml(code, codeOptions); } };
    } };
});

import { markdownToHast } from './safeMarkdownHast';

// The page checks a stored tree again and would hide these, so the tree itself is looked at.
it('the tree is sanitized before it is stored', async () => {
    const tree = JSON.stringify(await markdownToHast([
        'kept <script>alert(1)</script>', '<iframe src="https://evil.test"></iframe>', '<img src="x" onerror="alert(2)">',
        '[link](javascript:alert(3)) ![image](data:text/html,x)',
    ].join('\n\n')));
    expect(tree).toContain('kept');
    expect(tree).toContain('"tagName":"a"');
    expect(tree).not.toMatch(/"raw"|script|iframe|evil\.test|onerror|data:/);
});

it('a line of code gets five seconds, not half a second, before it is left plain', async () => {
    await markdownToHast('```js\nconst a = 1;\n```');
    expect(calls.map(({ tokenizeTimeLimit }) => tokenizeTimeLimit)).toEqual([5000]);
});
