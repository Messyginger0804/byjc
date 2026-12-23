import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const dir = import.meta.dirname;
const files = [path.join(dir, '../JokeSection.jsx'), ...readdirSync(dir)
    .filter((name) => /\.jsx?$/.test(name) && !name.includes('.test.'))
    .map((name) => path.join(dir, name))];

describe('the joke card', () => {
    it('animates with CSS and loads no animation library', () => {
        expect(files.length).toBeGreaterThan(5);
        for (const file of files) expect(readFileSync(file, 'utf8'), file).not.toMatch(/['"](motion|framer-motion)[/'"]/);
    });
});
