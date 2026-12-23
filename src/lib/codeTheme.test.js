import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { renderSafeMarkdown } from './safeMarkdown';

const luminance = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
    const [x, y] = [luminance(a), luminance(b)];
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

describe('code comment contrast', () => {
    it('renders comments in a colour the stylesheet raises to at least 4.5:1 on the block background', async () => {
        const html = renderToStaticMarkup(await renderSafeMarkdown('```js\n// note\nconst a = 1\n```\n'));
        const background = html.match(/<pre style="background-color:(#[0-9a-f]{6})/i)[1];
        const comment = html.match(/<span style="color:(#[0-9a-f]{6})">\/\/ note/i)[1];
        const css = fs.readFileSync(path.join(process.cwd(), 'src/app/globals.css'), 'utf8');
        const rule = css.match(new RegExp(`\\[style\\*="color:${comment}" i\\]\\s*\\{\\s*color:\\s*(#[0-9a-f]{6})`, 'i'));
        const effective = rule ? rule[1] : comment;
        expect(ratio(effective, background)).toBeGreaterThanOrEqual(4.5);
    });
});

describe('fence languages', () => {
    const block = async (language) => renderToStaticMarkup(await renderSafeMarkdown(`\`\`\`${language}\nNAME=value # note\n\`\`\`\n`));

    it('highlights an env fence as the highlighter highlights dotenv, and keeps its label', async () => {
        const env = await block('env');
        expect(env).toContain('data-language="env"');
        expect(new Set(env.match(/<span style="color:#[0-9A-F]{6}"/gi)).size).toBeGreaterThan(1);
        expect(env.replaceAll('"env"', '"dotenv"')).toBe(await block('dotenv'));
    });

    it('shows a fence in an unknown language as plain text', async () => {
        const unknown = await block('no-such-language');
        expect(unknown.replace(/<[^>]+>/g, '')).toContain('NAME=value # note');
    });
});
