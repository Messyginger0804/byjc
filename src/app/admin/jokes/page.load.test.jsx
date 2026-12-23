import React from 'react';
// @vitest-environment jsdom
import { act, cleanup, render, screen, fireEvent } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const push = vi.hoisted(() => vi.fn());
const router = vi.hoisted(() => ({ push }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

import AdminJokesPage from './page';

const joke = (id, extra = {}) => ({ id, setup: `Setup ${id}`, punchline: `Punch ${id}`, jc_starred: false, top10_rank: null, ...extra });
const reply = (data, page, pages) => ({ ok: true, status: 200, json: async () => ({ data, meta: { page, limit: 200, total: data.length, pages } }) });
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
// By each element's whole text: after the search debounce the term is highlighted, which splits a setup in two.
const isSetup = (node) => /^Setup \d+$/.test(node.textContent);
const listed = () => screen.queryAllByText((_, node) => isSetup(node) && ![...node.children].some(isSetup))
    .map((node) => node.textContent);

beforeEach(() => { push.mockReset(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('admin jokes page loading', () => {
    it('lists every page of jokes once', async () => {
        global.fetch = vi.fn(async (url) => (new URL(url, 'http://x').searchParams.get('page') === '2'
            // A joke added between two page requests shows up in both.
            ? reply([joke(2), joke(3)], 2, 2)
            : reply([joke(1), joke(2)], 1, 2)));
        render(<AdminJokesPage />);
        await settle();
        expect(listed()).toEqual(['Setup 1', 'Setup 2', 'Setup 3']);
        expect(global.fetch).toHaveBeenCalledTimes(2);
        expect(global.fetch.mock.calls[0][0]).toContain('limit=200');
    });

    it('sends a visitor without a session to the login page', async () => {
        global.fetch = vi.fn(async () => ({ ok: false, status: 401, json: async () => ({}) }));
        render(<AdminJokesPage />);
        await settle();
        expect(push).toHaveBeenCalledWith('/admin/login');
    });

    it('does not let a slow full list replace newer search results', async () => {
        let finishFull;
        global.fetch = vi.fn((url) => (url.includes('search=')
            ? Promise.resolve(reply([joke(7)], 1, 1))
            : new Promise((resolve) => { finishFull = () => resolve(reply([joke(1)], 1, 1)); })));
        render(<AdminJokesPage />);
        fireEvent.change(screen.getByRole('textbox'), { target: { value: '7' } });
        fireEvent.click(screen.getByRole('button', { name: /^search/i }));
        await settle();
        await act(async () => { finishFull(); });
        await settle();
        expect(listed()).toEqual(['Setup 7']);
    });

    // Saving replaces the whole ranking, so nothing may be staged or saved before the ranking is known.
    const ranked = [joke(1, { top10_rank: 1 }), joke(2, { top10_rank: 2 })];
    const search = () => {
        fireEvent.change(screen.getByRole('textbox'), { target: { value: '7' } });
        fireEvent.click(screen.getByRole('button', { name: /^search/i }));
        return settle();
    };
    const stage = () => fireEvent.click(screen.getByRole('button', { name: /add to top 10/i }));
    const save = async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Save Top 10' }));
        await settle();
    };
    const saved = () => global.fetch.mock.calls
        .filter(([url]) => url === '/api/jokes/top10')
        .map(([, options]) => JSON.parse(options.body).jokeIds);

    it('keeps the saved ranking when a search overtakes the first load', async () => {
        let finishFull;
        global.fetch = vi.fn((url) => {
            if (url === '/api/jokes/top10') return Promise.resolve({ ok: true, json: async () => ({ savedIds: [1, 2, 7], droppedCount: 0 }) });
            if (url.includes('search=') || finishFull) return Promise.resolve(reply([joke(7)], 1, 1));
            return new Promise((resolve) => { finishFull = () => resolve(reply(ranked, 1, 1)); });
        });
        render(<AdminJokesPage />);
        await search();

        stage();
        expect(screen.getByText('0/15 staged')).toBeTruthy();
        expect(screen.getByText(/saved top 10 has not loaded/i)).toBeTruthy();

        await act(async () => { finishFull(); });
        await settle();
        expect(listed()).toEqual(['Setup 7']);
        stage();
        await save();
        expect(saved()).toEqual([[1, 2, 7]]);
    });

    it('keeps the ranking of the newest full load when an older one finishes after it', async () => {
        let finishOlder;
        global.fetch = vi.fn(() => (finishOlder
            ? Promise.resolve(reply(ranked, 1, 1))
            : new Promise((resolve) => { finishOlder = () => resolve(reply([joke(1), joke(2)], 1, 1)); })));
        render(<AdminJokesPage />);
        // Clear asks for the full list again while the first request is still out.
        fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
        await settle();
        await act(async () => { finishOlder(); });
        await settle();
        // The older answer has no ranking. Taken as the saved one, it would leave the draft looking unsaved.
        expect(screen.getByText('2/15 staged')).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Save Top 10' }).disabled).toBe(true);
    });

    it('stages nothing while the first load has failed', async () => {
        global.fetch = vi.fn(async (url) => (url.includes('search=')
            ? reply([joke(7)], 1, 1)
            : { ok: false, status: 500, json: async () => ({}) }));
        render(<AdminJokesPage />);
        await settle();
        await search();
        stage();
        expect(screen.getByText('0/15 staged')).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Save Top 10' }).disabled).toBe(true);
        expect(saved()).toEqual([]);
    });
});
