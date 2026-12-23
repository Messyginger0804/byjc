import { describe, it, expect } from 'vitest';
import sharp from 'sharp';
import { contentHash, detectFormat, dimensions, duplicateGroups, totalBytes } from './inspect.js';

const image = (format) => sharp({ create: { width: 12, height: 8, channels: 3, background: '#3568bd' } }).toFormat(format).toBuffer();

describe('detectFormat', () => {
    it.each(['png', 'jpeg', 'webp', 'avif'])('reads %s from the bytes', async (format) => {
        expect(detectFormat(await image(format))).toBe(format);
    });
    it('returns null for something that is not one of those images', () => {
        expect(detectFormat(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    });
});

describe('dimensions', () => {
    it('reports width and height', async () => {
        expect(await dimensions(await image('png'))).toEqual({ width: 12, height: 8 });
    });
    it('rejects bytes that do not decode', async () => {
        await expect(dimensions(Buffer.from('not an image'))).rejects.toThrow();
    });
});

describe('totalBytes', () => {
    it('adds the sizes, and is zero for no files', () => {
        expect(totalBytes([{ bytes: 3 }, { bytes: 4 }])).toBe(7);
        expect(totalBytes([])).toBe(0);
    });
});

describe('duplicateGroups', () => {
    it('groups files with identical content', () => {
        const same = contentHash(Buffer.from('a'));
        const files = [{ path: 'b', hash: same }, { path: 'c', hash: contentHash(Buffer.from('c')) }, { path: 'a', hash: same }];
        expect(duplicateGroups(files)).toEqual([['a', 'b']]);
    });
});
