import React from 'react';
// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import SlideShow from './SlideShow';

afterEach(cleanup);

const ITEMS = ['One', 'Two', 'Three'].map((title) => ({ title }));
const show = (items = ITEMS) =>
    render(<SlideShow label="Projects slideshow" items={items} renderItem={({ title }) => <a href={`/${title}`}>{title}</a>} />);

const region = () => screen.getByRole('region', { name: 'Projects slideshow' });
/** The label of the one slide that can be used: others may be in the page, but must be inert. */
const current = () => Array.from(region().querySelectorAll('[aria-roledescription="slide"]:not([inert])')).map((el) => el.getAttribute('aria-label'));

describe('SlideShow', () => {
    it('renders nothing without items', () => {
        expect(show([]).container.firstChild).toBeNull();
    });

    it('is a labelled carousel that starts on the first slide', () => {
        show();
        expect(region().getAttribute('aria-roledescription')).toBe('carousel');
        expect(region().tabIndex).toBe(0);
        expect(current()).toEqual(['1 of 3']);
        expect(screen.getByRole('link', { name: 'One' })).toBeTruthy();
        expect(screen.getByText('Use the left and right arrow keys to change slides.')).toBeTruthy();
    });

    it('moves with the arrow keys and wraps at both ends', async () => {
        show();
        for (const [key, label] of [['ArrowRight', '2 of 3'], ['ArrowRight', '3 of 3'], ['ArrowRight', '1 of 3'], ['ArrowLeft', '3 of 3']]) {
            expect(fireEvent.keyDown(region(), { key })).toBe(false);
            await waitFor(() => expect(current()).toEqual([label]));
        }
        expect(fireEvent.keyDown(region(), { key: 'a' })).toBe(true);
    });

    it('moves with the buttons and announces the new slide politely', async () => {
        show();
        fireEvent.click(screen.getByRole('button', { name: 'Next slide' }));
        await waitFor(() => expect(current()).toEqual(['2 of 3']));
        const live = region().querySelector('[aria-live="polite"][aria-atomic="true"]');
        expect(live.textContent).toContain('Two');
        expect(live.textContent).not.toContain('One');
        fireEvent.click(screen.getByRole('button', { name: 'Previous slide' }));
        await waitFor(() => expect(current()).toEqual(['1 of 3']));
    });

    it('announces everything on the new slide, and nothing before the first change', async () => {
        const items = ITEMS.map((item) => ({ ...item, desc: `About ${item.title}.`, tag: `Tag ${item.title}` }));
        render(<SlideShow items={items} renderItem={({ title, desc, tag }) => <><h3>{title}</h3><p>{desc}</p><a href="/x">{tag}</a></>} />);
        const live = document.querySelector('[aria-live="polite"][aria-atomic="true"]');
        expect(live.textContent).toBe('');
        fireEvent.click(screen.getByRole('button', { name: 'Next slide' }));
        await waitFor(() => expect(live.textContent).toBe('2 of 3: Two About Two. Tag Two'));
        fireEvent.click(screen.getByRole('button', { name: 'Previous slide' }));
        await waitFor(() => expect(live.textContent).toBe('1 of 3: One About One. Tag One'));
    });

    it('keeps the focus in the carousel when the slide that has it leaves', async () => {
        show();
        const link = screen.getByRole('link', { name: 'One' });
        link.focus();
        fireEvent.keyDown(link, { key: 'ArrowRight' });
        expect(document.activeElement).toBe(region());
        await waitFor(() => expect(current()).toEqual(['2 of 3']));
        expect(document.activeElement).toBe(region());
    });

    it('has the first slide in the server HTML', () => {
        const html = renderToString(<SlideShow items={ITEMS} renderItem={({ title }) => <b>{title}</b>} />);
        expect(html).toContain('<b>One</b>');
        expect(html).not.toContain('<b>Two</b>');
    });

    it('follows a swipe once the list has come to rest', async () => {
        show();
        const track = region().firstElementChild;
        Object.defineProperty(track, 'clientWidth', { value: 400 });
        screen.getByRole('link', { name: 'One' }).focus();
        track.scrollLeft = 810;
        fireEvent.scroll(track);
        expect(current()).toEqual(['1 of 3']);
        await waitFor(() => expect(current()).toEqual(['3 of 3']));
        expect(document.activeElement).toBe(region());
    });

    it('has no axe violations', async () => {
        const { container } = show();
        expect((await axe(container, { rules: { 'color-contrast': { enabled: false } } })).violations).toEqual([]);
    });
});
