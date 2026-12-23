import { describe, it, expect } from 'vitest';
import sharp from 'sharp';
import { imageSimilarity, ssim } from './similarity.js';

const WIDTH = 64;
const HEIGHT = 64;
const gradient = Uint8Array.from({ length: WIDTH * HEIGHT }, (_, i) => ((i % WIDTH) * 2 + Math.floor(i / WIDTH) * 2));
const rgb = (plane) => Buffer.from(Uint8Array.from({ length: plane.length * 3 }, (_, i) => plane[Math.floor(i / 3)]));
const png = (plane) => sharp(rgb(plane), { raw: { width: WIDTH, height: HEIGHT, channels: 3 } }).png().toBuffer();

describe('ssim', () => {
    it('is 1 for identical planes', () => {
        expect(ssim(gradient, gradient, WIDTH, HEIGHT)).toBeCloseTo(1, 10);
    });
    it('falls well below the 0.97 gate when the gradient is posterised', () => {
        const banded = gradient.map((v) => v & 0xe0);
        expect(ssim(gradient, banded, WIDTH, HEIGHT)).toBeLessThan(0.97);
    });
    it('rejects planes of different sizes', () => {
        expect(() => ssim(gradient, gradient.subarray(1), WIDTH, HEIGHT)).toThrow(/width x height/);
    });
});

describe('imageSimilarity', () => {
    it('scores a lossless copy as 1', async () => {
        const original = await png(gradient);
        const { score, worstChannel } = await imageSimilarity(original, original, { width: 32 });
        expect(score).toBeCloseTo(1, 6);
        expect(worstChannel).toBeCloseTo(1, 6);
    });
    it('scores a damaged copy low', async () => {
        const { score } = await imageSimilarity(await png(gradient), await png(gradient.map((v) => v & 0xc0)));
        expect(score).toBeLessThan(0.97);
    });
    it('scores the alpha plane itself in worstChannel', async () => {
        // Over mid grey, compositing on black or white halves the damage; the alpha plane shows all of it.
        const banded = gradient.map((v) => v & 0xe0);
        const grey = (alpha) => sharp(
            Buffer.from(Uint8Array.from({ length: alpha.length * 4 }, (_, i) => (i % 4 === 3 ? alpha[Math.floor(i / 4)] : 128))),
            { raw: { width: WIDTH, height: HEIGHT, channels: 4 } },
        ).png().toBuffer();
        const { worstChannel } = await imageSimilarity(await grey(gradient), await grey(banded));
        expect(worstChannel).toBeLessThanOrEqual(ssim(gradient, banded, WIDTH, HEIGHT) + 1e-9);
    });
    it('sees lost transparency', async () => {
        const rgba = (alpha) => sharp({ create: { width: 16, height: 16, channels: 4, background: { r: 200, g: 40, b: 40, alpha } } }).png().toBuffer();
        const { score } = await imageSimilarity(await rgba(0), await rgba(1));
        expect(score).toBeLessThan(0.97);
    });
});
