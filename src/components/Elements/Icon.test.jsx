// @vitest-environment jsdom
import React from 'react';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';

vi.mock('@/components/Motion/Reveal', () => ({ default: ({ children }) => <div>{children}</div> }));
vi.mock('@/components/Motion/Stagger', () => {
    const Pass = ({ as: As = 'div', children }) => <As>{children}</As>;
    return { Stagger: Pass, StaggerItem: Pass };
});
// eslint-disable-next-line @next/next/no-img-element
vi.mock('next/image', () => ({ default: ({ alt }) => <img alt={alt} /> }));

import Avator from '@/components/Portfolio/Avator';
import Skills from '@/components/Portfolio/Skills';
import Stack from '@/components/Home/Stack';
import Socials from '@/components/Socials/Index';
import * as tech from '@/data/tech';
import Icon from './Icon';

afterEach(cleanup);

// Not import.meta.url: under jsdom that is no file: URL.
const read = (file) => new DOMParser().parseFromString(
    readFileSync(path.resolve(process.cwd(), 'src/assets/icons', file), 'utf8'),
    'image/svg+xml',
);
const sprites = Object.fromEntries(['sprite.svg', 'sprite-more.svg'].map((file) => [file, read(file)]));
const idsOf = (file) => [...sprites[file].querySelectorAll('symbol')].map((s) => s.id);
const all = Object.values(sprites).flatMap((sprite) => [...sprite.querySelectorAll('symbol')]);
const symbols = new Map(all.map((s) => [s.id, s]));
const target = (use) => use.getAttribute('href').split('#')[1];
// Which of the two files a <use> points into. The tests get the file's own name, a build a hashed one.
const fileOf = (use) => (/sprite-more[^/]*\.svg#/.test(use.getAttribute('href')) ? 'sprite-more.svg' : 'sprite.svg');

describe('Icon', () => {
    it('draws a symbol of the sprite in the current colour, hidden from assistive technology', () => {
        const { container } = render(<Icon name="react" className="text-2xl" />);
        const svg = container.querySelector('svg');
        expect(svg.getAttribute('aria-hidden')).toBe('true');
        expect(svg.getAttribute('fill')).toBe('currentColor');
        expect(svg.getAttribute('width')).toBe('1em');
        expect(svg.getAttribute('class')).toBe('text-2xl');
        expect(svg.querySelector('use').getAttribute('href')).toMatch(/sprite[^#]*\.svg#react$/);
    });

    it('takes a size in pixels', () => {
        const { container } = render(<Icon name="react" size={20} />);
        expect(container.querySelector('svg').getAttribute('height')).toBe('20');
    });
});

describe('the sprites', () => {
    it('are well formed, share no name, and every symbol has a view box and a shape', () => {
        for (const [file, sprite] of Object.entries(sprites)) expect(sprite.querySelector('parsererror'), file).toBeNull();
        expect(symbols.size).toBeGreaterThan(0);
        expect(symbols.size).toBe(all.length);
        for (const [id, symbol] of symbols) {
            expect(symbol.getAttribute('viewBox'), id).toMatch(/^0 0 [\d.]+ [\d.]+$/);
            expect(symbol.querySelector('path, rect, circle, polyline, polygon, line'), id).toBeTruthy();
        }
    });

    it('are referred to by the file that holds the symbol, for every icon of the tech lists', () => {
        const items = Object.values(tech).flat();
        // OpenCode is drawn with letters, not an icon.
        const drawn = items.filter((item) => item.name !== 'OpenCode');
        const { container } = render(<>{drawn.map((item, i) => <span key={i}>{item.icon}</span>)}</>);
        const uses = [...container.querySelectorAll('use')];
        expect(uses.length).toBe(drawn.length);
        expect(uses.filter((use) => !idsOf(fileOf(use)).includes(target(use))).map(target)).toEqual([]);
    });

    it('strokes in the current colour wherever a symbol draws with strokes', () => {
        const stroked = [...symbols.values()].filter((symbol) => symbol.querySelector('[stroke-width]'));
        expect(stroked.map((symbol) => symbol.id)).toEqual(['nextjs', 'alpinejs']);
        for (const symbol of stroked) expect(symbol.querySelector('[stroke="currentColor"]'), symbol.id).toBeTruthy();
    });

    // The home page is the common first visit: its file holds what it draws and nothing for other pages.
    it('give the home page one file, with exactly the symbols it draws', () => {
        const { container } = render(<Stack />);
        const uses = [...container.querySelectorAll('use')];
        expect([...new Set(uses.map(fileOf))]).toEqual(['sprite.svg']);
        expect([...new Set(uses.map(target))].sort()).toEqual(idsOf('sprite.svg').sort());
    });

    it('holds no symbol that nothing draws, so no visitor downloads a dead one', () => {
        const source = readdirSync(path.resolve(process.cwd(), 'src'), { recursive: true })
            .filter((file) => /\.jsx?$/.test(file) && !/\.test\./.test(file))
            .map((file) => readFileSync(path.resolve(process.cwd(), 'src', file), 'utf8'))
            .join('\n');
        const named = new Set([...source.matchAll(/<Icon name="([^"]+)"/g)].map((found) => found[1]));
        expect([...symbols.keys()].filter((id) => !named.has(id))).toEqual([]);
    });
});

describe('components that show icons', () => {
    const uses = (link) => [...link.querySelectorAll('use')].map(target);

    // These pages show no other icon of the sprite, so theirs are drawn in the HTML.
    it.each([
        ['Socials', Socials, ['LinkedIn', 'GitHub', 'Discord']],
        ['Avator', Avator, ['LinkedIn', 'GitHub', 'Contact']],
    ])('%s keeps its link names, each with an inline icon and nothing from the sprite', (_name, Component, names) => {
        render(<Component />);
        for (const name of names) {
            const link = screen.getByRole('link', { name });
            expect(link.querySelectorAll('svg'), name).toHaveLength(1);
            expect(link.querySelector('svg path'), name).toBeTruthy();
            expect(uses(link), name).toEqual([]);
        }
    });

    it('Socials, Avator and Skills have no axe violations', async () => {
        const { container } = render(<><Socials /><Avator /><Skills /></>);
        expect((await axe(container, { rules: { 'color-contrast': { enabled: false } } })).violations).toEqual([]);
    });

    it('Skills keeps a named documentation link per tool, each with one hidden icon', () => {
        const { container } = render(<Skills />);
        const link = screen.getByRole('link', { name: 'Drizzle ORM documentation' });
        expect(uses(link)).toEqual(['prisma']);
        expect(link.querySelector('[aria-hidden="true"] svg')).toBeTruthy();
        expect(container.querySelectorAll('svg path')).toHaveLength(0);
    });
});
