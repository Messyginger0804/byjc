import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import manifest from './manifest';

describe('web manifest', () => {
    it('only lists icons that exist in public/', () => {
        const icons = manifest().icons;
        expect(icons.length).toBeGreaterThan(0);
        for (const icon of icons) {
            expect(path.extname(icon.src), icon.src).not.toBe('');
            expect(fs.existsSync(path.join(process.cwd(), 'public', icon.src)), icon.src).toBe(true);
        }
    });

    it('lists the 512 pixel icon with its file extension', () => {
        expect(manifest().icons.find((i) => i.sizes === '512x512').src).toBe('/android-chrome-512x512.png');
    });
});
