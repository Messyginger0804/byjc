import { describe, expect, it } from 'vitest';
import Image, { contentType, size } from './opengraph-image';

describe('default social image', () => {
    it('renders a PNG at the standard card size', async () => {
        const res = Image();
        expect(contentType).toBe('image/png');
        expect(size).toEqual({ width: 1200, height: 630 });
        expect(res.headers.get('content-type')).toBe('image/png');
        const bytes = new Uint8Array(await res.arrayBuffer());
        expect([...bytes.slice(1, 4)]).toEqual([0x50, 0x4e, 0x47]);
    });
});
