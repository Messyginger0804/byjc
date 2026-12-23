import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { detectFormat } from './inspect.js';

const root = path.resolve(import.meta.dirname, '../..');
const mapping = JSON.parse(readFileSync(path.join(root, 'src/data/ogImages.json'), 'utf8'));
// The mapping holds URL paths, which are files under public/.
const file = (url) => path.join(root, 'public', url);

describe('social card mapping', () => {
    it.each(Object.entries(mapping))('%s names an existing image and a JPEG card', (original, card) => {
        expect(existsSync(file(original)), `missing ${original}`).toBe(true);
        expect(existsSync(file(card)), `missing ${card}`).toBe(true);
        expect(detectFormat(readFileSync(file(card))), `${card} is not a JPEG`).toBe('jpeg');
    });
});
