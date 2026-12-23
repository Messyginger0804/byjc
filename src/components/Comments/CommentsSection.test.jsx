import React from 'react';
// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { hydrateRoot } from 'react-dom/client';
import { renderToStaticMarkup, renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

let CommentsSection;

const json = (status, data) => ({ ok: status >= 200 && status < 300, status, json: async () => data });
let postResult;

// Each test is a document of its own: the module remembers what was posted in the one that is open.
beforeEach(async () => {
    vi.resetModules();
    ({ default: CommentsSection } = await import('./CommentsSection'));
    refresh.mockReset();
    postResult = json(201, { id: 9, name: 'Alice', body: 'Hello there', created_at: '2026-01-02T00:00:00Z' });
    global.fetch = vi.fn(async (url, init) => (init?.method === 'POST' ? postResult : json(200, [])));
});
afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
});

const honeypot = () => document.querySelector('input[name="hp_field"]');
const fill = (name, body) => {
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: name } });
    fireEvent.change(screen.getByLabelText('Write a comment'), { target: { value: body } });
};
const postCall = () => global.fetch.mock.calls.find(([, init]) => init?.method === 'POST');

describe('CommentsSection form', () => {
    it('renders a hidden honeypot that is off-screen, not focusable and not autofilled', async () => {
        render(<CommentsSection slug="a-post" />);
        await screen.findByText('Be the first to leave a comment!');
        const input = honeypot();
        expect(input).not.toBeNull();
        expect(input.getAttribute('aria-hidden')).toBe('true');
        expect(input.tabIndex).toBe(-1);
        expect(input.getAttribute('autocomplete')).toBe('off');
        expect(input.style.display).not.toBe('none');
        expect(input.style.position).toBe('absolute');
        expect(input.style.left).toBe('-10000px');
        expect(input.value).toBe('');
    });

    it('sends the honeypot value in the JSON body, empty for a person', async () => {
        render(<CommentsSection slug="a-post" />);
        await screen.findByText('Be the first to leave a comment!');
        fill('Alice', 'Hello there');
        fireEvent.click(screen.getByRole('button', { name: 'Post Comment' }));
        await screen.findByText('Hello there');
        expect(JSON.parse(postCall()[1].body)).toEqual({ name: 'Alice', body: 'Hello there', hp_field: '' });
    });

    it('sends what a bot typed into the honeypot', async () => {
        render(<CommentsSection slug="a-post" />);
        await screen.findByText('Be the first to leave a comment!');
        fill('Bot', 'Buy now');
        fireEvent.change(honeypot(), { target: { value: 'http://spam.example' } });
        fireEvent.click(screen.getByRole('button', { name: 'Post Comment' }));
        await waitFor(() => expect(postCall()).toBeTruthy());
        expect(JSON.parse(postCall()[1].body).hp_field).toBe('http://spam.example');
    });

    it('announces a validation error through role="alert"', async () => {
        render(<CommentsSection slug="a-post" />);
        await screen.findByText('Be the first to leave a comment!');
        expect(screen.queryByRole('alert')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Post Comment' }));
        expect((await screen.findByRole('alert')).textContent).toBe('Name and comment are required.');
        expect(postCall()).toBeUndefined();
    });

    it('announces a server error through role="alert"', async () => {
        postResult = json(500, { error: 'Failed to create comment' });
        render(<CommentsSection slug="a-post" />);
        await screen.findByText('Be the first to leave a comment!');
        fill('Alice', 'Hello there');
        fireEvent.click(screen.getByRole('button', { name: 'Post Comment' }));
        expect((await screen.findByRole('alert')).textContent).toBe('Failed to create comment');
    });

    it.each([
        [409, 'That comment was already posted.'],
        [429, 'Please wait a moment before posting again.'],
    ])('shows the %s message through role="alert"', async (status, message) => {
        postResult = json(status, {});
        render(<CommentsSection slug="a-post" />);
        await screen.findByText('Be the first to leave a comment!');
        fill('Alice', 'Hello there');
        fireEvent.click(screen.getByRole('button', { name: 'Post Comment' }));
        await waitFor(() => expect(screen.getAllByRole('alert').some(a => a.textContent === message)).toBe(true));
    });

    it('explains a duplicate when the refresh also fails', async () => {
        postResult = json(409, {});
        render(<CommentsSection slug="a-post" />);
        await screen.findByText('Be the first to leave a comment!');
        const original = global.fetch;
        global.fetch = vi.fn(async (url, init) => (init?.method === 'POST' ? postResult : json(500, {})));
        fill('Alice', 'Hello there');
        fireEvent.click(screen.getByRole('button', { name: 'Post Comment' }));
        expect((await screen.findByRole('alert')).textContent).toContain('could not be refreshed');
        global.fetch = original;
    });

    it('shows a network error when the post request throws', async () => {
        render(<CommentsSection slug="a-post" />);
        await screen.findByText('Be the first to leave a comment!');
        global.fetch = vi.fn(async () => { throw new Error('offline'); });
        fill('Alice', 'Hello there');
        fireEvent.click(screen.getByRole('button', { name: 'Post Comment' }));
        expect((await screen.findByRole('alert')).textContent).toBe('Network error. Please try again.');
    });

    it('shows a load error when the comments cannot be fetched', async () => {
        global.fetch = vi.fn(async () => json(500, {}));
        render(<CommentsSection slug="a-post" />);
        expect((await screen.findByRole('alert')).textContent).toContain('could not be loaded');
    });

    it('lists existing comments', async () => {
        global.fetch = vi.fn(async () => json(200, [{ id: 1, name: 'Bob', body: 'First', created_at: '2026-01-02T00:00:00Z' }]));
        render(<CommentsSection slug="a-post" />);
        expect(await screen.findByText('First')).toBeTruthy();
    });
});

const comment = (id, over = {}) => ({
    id, name: `Reader ${id}`, body: `Comment ${id}`, created_at: new Date(Date.UTC(2026, 0, 2, 12, 0, id)).toISOString(), ...over,
});
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, index) => comment(from + index));
const bodies = () => [...document.querySelectorAll('li p')].map((p) => p.textContent);
const readCalls = () => global.fetch.mock.calls.filter(([, init]) => init?.method !== 'POST');
const settle = () => act(async () => { await new Promise((resolve) => { setTimeout(resolve, 20); }); });
const submit = (name, body) => {
    fill(name, body);
    fireEvent.click(screen.getByRole('button', { name: 'Post Comment' }));
};

describe('comments that came with the page', () => {
    // The database orders by microseconds; the browser only sees milliseconds.
    it('keeps the order of the server for comments of the same millisecond', async () => {
        const at = { created_at: '2026-01-02T12:00:00.000Z' };
        const thread = [comment(8, at), comment(7, at), comment(9, at)];
        const { rerender } = render(<CommentsSection slug="a-post" comments={[thread[1]]} complete />);
        rerender(<CommentsSection slug="a-post" comments={thread} complete />);
        expect(bodies()).toEqual(['Comment 8', 'Comment 7', 'Comment 9']);
    });

    it('shows a complete list with its count and asks the server for nothing', async () => {
        render(<CommentsSection slug="a-post" comments={range(1, 3)} complete />);
        expect(bodies()).toEqual(['Comment 1', 'Comment 2', 'Comment 3']);
        expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Comments (3)');
        await settle();
        expect(global.fetch).not.toHaveBeenCalled();
    });

    it('shows the empty message at once when the post has no comments', async () => {
        render(<CommentsSection slug="a-post" comments={[]} complete />);
        expect(screen.getByText('Be the first to leave a comment!')).toBeTruthy();
        await settle();
        expect(global.fetch).not.toHaveBeenCalled();
    });

    it('is part of the server HTML, with the date in the time zone of the blog', () => {
        const html = renderToStaticMarkup(<CommentsSection slug="a-post" comments={[comment(1, { created_at: '2026-01-02T03:00:00.000Z' })]} complete />);
        expect(html).toContain('Comment 1');
        expect(html).toContain('Jan 1, 2026');
    });

    it('loads the whole thread when the page holds only its newest part', async () => {
        global.fetch = vi.fn(async () => json(200, range(1, 35)));
        render(<CommentsSection slug="a-post" comments={range(6, 35)} complete={false} />);
        expect(bodies()).toHaveLength(30);
        expect(screen.getByRole('heading', { level: 2 }).textContent.trim()).toBe('Comments');
        await waitFor(() => expect(bodies()).toEqual(range(1, 35).map((c) => c.body)));
        expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Comments (35)');
        expect(readCalls()).toHaveLength(1);
    });

    it('says so when the rest of the thread cannot be loaded, and gives no count', async () => {
        global.fetch = vi.fn(async () => json(500, {}));
        render(<CommentsSection slug="a-post" comments={range(6, 35)} complete={false} />);
        expect((await screen.findByRole('alert')).textContent).toContain('Earlier comments could not be loaded');
        expect(bodies()).toHaveLength(30);
        expect(screen.getByRole('heading', { level: 2 }).textContent.trim()).toBe('Comments');
    });

    it('asks the server when the page could not read the comments', async () => {
        global.fetch = vi.fn(async () => json(200, range(1, 2)));
        render(<CommentsSection slug="a-post" comments={null} complete={false} />);
        expect(screen.getByText('Loading comments...')).toBeTruthy();
        await waitFor(() => expect(bodies()).toEqual(['Comment 1', 'Comment 2']));
    });
});

describe('after posting', () => {
    it('shows the comment at once, last, and asks the router for the new page', async () => {
        postResult = json(201, comment(4, { body: 'Mine' }));
        render(<CommentsSection slug="a-post" comments={range(1, 3)} complete />);
        submit('Alice', 'Mine');
        await waitFor(() => expect(bodies()).toEqual(['Comment 1', 'Comment 2', 'Comment 3', 'Mine']));
        expect(refresh).toHaveBeenCalledTimes(1);
        expect(readCalls()).toHaveLength(0);
    });

    it('neither doubles nor drops it when the refreshed page arrives, with it or still without it', async () => {
        postResult = json(201, comment(4, { body: 'Mine' }));
        const view = render(<CommentsSection slug="a-post" comments={range(1, 3)} complete />);
        submit('Alice', 'Mine');
        await screen.findByText('Mine');
        view.rerender(<CommentsSection slug="a-post" comments={range(1, 3)} complete />);
        expect(bodies()).toEqual(['Comment 1', 'Comment 2', 'Comment 3', 'Mine']);
        view.rerender(<CommentsSection slug="a-post" comments={[...range(1, 3), comment(4, { body: 'Mine' })]} complete />);
        expect(bodies()).toEqual(['Comment 1', 'Comment 2', 'Comment 3', 'Mine']);
    });

    it('keeps the oldest comment in place when the thread outgrows what the page holds', async () => {
        const view = render(<CommentsSection slug="a-post" comments={range(1, 30)} complete />);
        postResult = json(201, comment(31));
        submit('Alice', 'Comment 31');
        await screen.findByText('Comment 31');
        let answer;
        global.fetch = vi.fn(() => new Promise((resolve) => { answer = resolve; }));
        view.rerender(<CommentsSection slug="a-post" comments={range(2, 31)} complete={false} />);
        const all = range(1, 31).map((c) => c.body);
        expect(bodies()).toEqual(all);
        expect(readCalls()).toHaveLength(1);
        await act(async () => answer(json(200, range(1, 31))));
        expect(bodies()).toEqual(all);
        expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Comments (31)');
    });

    it('still shows it when the visitor comes back to a copy of the page made before it', async () => {
        postResult = json(201, comment(4, { body: 'Mine' }));
        const old = <CommentsSection slug="another-post" comments={range(1, 3)} complete />;
        render(old);
        submit('Alice', 'Mine');
        await screen.findByText('Mine');
        cleanup();
        render(old);
        expect(bodies()).toEqual(['Comment 1', 'Comment 2', 'Comment 3', 'Mine']);
        cleanup();
        render(<CommentsSection slug="a-third-post" comments={range(1, 3)} complete />);
        expect(bodies()).toEqual(['Comment 1', 'Comment 2', 'Comment 3']);
    });

    // The page decides again once no copy from before the comment can be left in the router. Without this, a comment
    // that the admin deleted would come back in the tab of its author for as long as the tab is open.
    it('stops adding it to the page once the copies from before it have expired', async () => {
        postResult = json(201, comment(4, { body: 'Mine' }));
        const without = <CommentsSection slug="a-post" comments={range(1, 3)} complete />;
        render(without);
        const posted = Date.now();
        submit('Alice', 'Mine');
        await screen.findByText('Mine');
        const clock = vi.spyOn(Date, 'now');
        const comeBackAfter = (minutes, page) => {
            cleanup();
            clock.mockReturnValue(posted + minutes * 60_000);
            render(page);
            return bodies();
        };
        expect(comeBackAfter(5, without)).toEqual(['Comment 1', 'Comment 2', 'Comment 3', 'Mine']);
        expect(comeBackAfter(6, without)).toEqual(['Comment 1', 'Comment 2', 'Comment 3']);
        expect(comeBackAfter(6, <CommentsSection slug="a-post" comments={[...range(1, 3), comment(4, { body: 'Mine' })]} complete />))
            .toEqual(['Comment 1', 'Comment 2', 'Comment 3', 'Mine']);
    });

    it('does not refresh when nothing was stored', async () => {
        postResult = json(429, {});
        render(<CommentsSection slug="a-post" comments={[]} complete />);
        submit('Alice', 'Hello there');
        await screen.findByRole('alert');
        expect(refresh).not.toHaveBeenCalled();
    });

    it('loads the list on a duplicate, because the page itself may be older than the first copy', async () => {
        postResult = json(409, {});
        render(<CommentsSection slug="a-post" comments={range(1, 2)} complete />);
        global.fetch = vi.fn(async (url, init) => (init?.method === 'POST' ? postResult : json(200, range(1, 3))));
        submit('Alice', 'Comment 3');
        expect((await screen.findByRole('alert')).textContent).toBe('That comment was already posted.');
        await waitFor(() => expect(bodies()).toEqual(['Comment 1', 'Comment 2', 'Comment 3']));
        expect(refresh).toHaveBeenCalledTimes(1);
    });
});

it('hydrates without a mismatch when the browser is in another time zone', async () => {
    const zone = process.env.TZ;
    const props = { slug: 'a-post', comments: [comment(1, { created_at: '2026-01-02T03:00:00.000Z' })], complete: true };
    const problems = [];
    try {
        process.env.TZ = 'America/Chicago';
        const container = document.createElement('div');
        document.body.append(container);
        container.innerHTML = renderToString(<CommentsSection {...props} />);
        const server = container.innerHTML;
        process.env.TZ = 'Asia/Tokyo';
        let root;
        await act(async () => { root = hydrateRoot(container, <CommentsSection {...props} />, { onRecoverableError: (error) => problems.push(error.message) }); });
        expect(problems).toEqual([]);
        expect(container.innerHTML).toBe(server);
        await act(async () => root.unmount());
        container.remove();
    } finally {
        if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone;
    }
});
