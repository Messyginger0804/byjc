// @vitest-environment jsdom
import React from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/components/Motion', () => {
    const Pass = ({ as: As = 'div', children, className }) => <As className={className}>{children}</As>;
    return { Reveal: Pass, Stagger: Pass, StaggerItem: Pass };
});
vi.mock('next/image', () => ({
    // eslint-disable-next-line @next/next/no-img-element
    default: ({ src, alt }) => <img alt={alt} src={src.src ?? src} />,
}));

import { timeline, community } from '@/data/about';
import OffTheClock from './OffTheClock';
import Story from './Story';

afterEach(cleanup);

const sources = (element) => [...render(element).container.querySelectorAll('img')].map((img) => img.getAttribute('src'));
const art = (list) => list.filter((src) => /(cyc|dsd2|serviceCollege)\./.test(src));

describe('imported art is WebP', () => {
    it('on the home page', () => {
        const found = art([...sources(<OffTheClock />), ...sources(<Story />)]);
        expect(found).toHaveLength(3);
        for (const src of found) expect(src).toMatch(/assets\/images\/\w+\.webp$/);
    });

    it('on the about page', () => {
        // The collages draw copies and crops sized for the page, so none of them loads the large art files.
        const found = [...timeline, ...community].flatMap((entry) => entry.images ?? []).map(({ src }) => String(src.src ?? src));
        expect(found).toHaveLength(39);
        expect(art(found)).toEqual([]);
        for (const src of found) expect(src).toMatch(/assets\/images\/timeline\/[\w-]+\.webp$/);
    });
});
