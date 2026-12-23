import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { contentHash, duplicateGroups } from './inspect.js';

// Copies that are meant to exist. The budget runner checks public/ and src/ separately; this covers both at once.
const NAMED_COPIES = [
    [
        'public/apple-touch-icon.png',
        'public/profile.png',
        'src/components/Portfolio/assets/profile.png',
        'src/public/profile.png',
    ],
    ['public/about-images/justme.png', 'src/components/Portfolio/assets/justme.png'],
    ['public/assets/mes/waterCoolerMe.png', 'src/app/privacy-policy/water-cooler.png'],
];

const root = path.resolve(import.meta.dirname, '../..');
const images = (dir) =>
    readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) => {
        const name = `${dir}/${entry.name}`;
        if (entry.isDirectory()) return images(name);
        return /\.(png|jpe?g|webp|avif|gif)$/i.test(name) ? [name] : [];
    });

describe('image copies', () => {
    it('are limited to the named ones', () => {
        const files = [...images('public'), ...images('src')].map((name) => ({
            path: name,
            hash: contentHash(readFileSync(path.join(root, name))),
        }));
        const unexpected = duplicateGroups(files).filter(
            (group) => !NAMED_COPIES.some((copies) => group.every((name) => copies.includes(name))),
        );
        expect(unexpected).toEqual([]);
    });
});
