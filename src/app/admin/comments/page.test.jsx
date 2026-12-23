import React from 'react';
// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const push = vi.hoisted(() => vi.fn());
const router = vi.hoisted(() => ({ push }));
// Stable object, like the real router.
vi.mock('next/navigation', () => ({ useRouter: () => router }));

import AdminCommentsPage from './page';

const json = (status, data) => ({ ok: status >= 200 && status < 300, status, json: async () => data });
const row = (id, extra = {}) => ({
    id, name: `Person ${id}`, body: `Body ${id}`, created_at: '2026-01-02T12:00:00Z',
    blog_title: `Post ${id}`, blog_slug: `post-${id}`, ...extra,
});
let routes;

beforeEach(() => {
    push.mockClear();
    routes = {
        list: () => json(200, { data: [row(2), row(1)], hasMore: false }),
        del: () => json(200, { success: true }),
    };
    global.fetch = vi.fn(async (url, init) => (init?.method === 'DELETE' ? routes.del(url) : routes.list(url)));
});
afterEach(() => cleanup());

const deleteCalls = () => global.fetch.mock.calls.filter(([, init]) => init?.method === 'DELETE');
const item = (name) => screen.getByText(name).closest('li');

describe('admin comments page', () => {
    it('lists comments with the post linked, the name, body and date', async () => {
        render(<AdminCommentsPage />);
        const li = (await screen.findByText('Person 2')).closest('li');
        expect(within(li).getByRole('link', { name: 'Post 2' }).getAttribute('href')).toBe('/blogs/post-2');
        expect(within(li).getByText('Body 2')).toBeTruthy();
        expect(within(li).getByText('Jan 2, 2026')).toBeTruthy();
        expect(global.fetch.mock.calls[0][0]).toBe('/api/admin/comments?limit=50&offset=0');
    });

    it('dates a comment by the blog zone, whatever zone the browser is in', async () => {
        const zone = process.env.TZ;
        process.env.TZ = 'Asia/Tokyo';
        try {
            // 23:30 on 4 May in Chicago, 5 May in Tokyo.
            routes.list = () => json(200, { data: [row(1, { created_at: '2026-05-05T04:30:00.000Z' })], hasMore: false });
            render(<AdminCommentsPage />);
            expect(await screen.findByText('May 4, 2026')).toBeTruthy();
        } finally {
            if (zone === undefined) delete process.env.TZ;
            else process.env.TZ = zone;
        }
    });

    it('renders markup in a comment as plain text', async () => {
        routes.list = () => json(200, { data: [row(1, { body: '<img src=x onerror=alert(1)>', name: '<b>x</b>' })], hasMore: false });
        render(<AdminCommentsPage />);
        expect(await screen.findByText('<img src=x onerror=alert(1)>')).toBeTruthy();
        expect(screen.getByText('<b>x</b>')).toBeTruthy();
        expect(document.querySelector('li img, li b')).toBeNull();
    });

    it('shows an empty state', async () => {
        routes.list = () => json(200, { data: [], hasMore: false });
        render(<AdminCommentsPage />);
        expect(await screen.findByText('No comments yet.')).toBeTruthy();
    });

    it('sends a signed-out admin to the login page', async () => {
        routes.list = () => json(401, { error: 'Unauthorized' });
        render(<AdminCommentsPage />);
        await waitFor(() => expect(push).toHaveBeenCalledWith('/admin/login'));
    });

    it('shows an error when the list cannot be loaded', async () => {
        routes.list = () => json(500, { error: 'x' });
        render(<AdminCommentsPage />);
        expect((await screen.findByRole('alert')).textContent).toBe('Comments could not be loaded.');
    });

    it('asks for confirmation before deleting, and cancel deletes nothing', async () => {
        render(<AdminCommentsPage />);
        await screen.findByText('Person 2');
        fireEvent.click(within(item('Person 2')).getByRole('button', { name: 'Delete' }));
        expect(deleteCalls()).toHaveLength(0);
        expect(within(item('Person 2')).getByText('Delete this comment?')).toBeTruthy();
        fireEvent.click(within(item('Person 2')).getByRole('button', { name: 'Cancel' }));
        expect(deleteCalls()).toHaveLength(0);
        expect(within(item('Person 2')).getByRole('button', { name: 'Delete' })).toBeTruthy();
    });

    it('deletes after confirmation and removes the row', async () => {
        render(<AdminCommentsPage />);
        await screen.findByText('Person 2');
        fireEvent.click(within(item('Person 2')).getByRole('button', { name: 'Delete' }));
        fireEvent.click(within(item('Person 2')).getByRole('button', { name: 'Confirm delete' }));
        await waitFor(() => expect(screen.queryByText('Person 2')).toBeNull());
        expect(deleteCalls().map(([url]) => url)).toEqual(['/api/admin/comments/2']);
        expect(screen.getByText('Person 1')).toBeTruthy();
    });

    it('treats a 404 as already gone and removes the row', async () => {
        routes.del = () => json(404, { error: 'Comment not found' });
        render(<AdminCommentsPage />);
        await screen.findByText('Person 2');
        fireEvent.click(within(item('Person 2')).getByRole('button', { name: 'Delete' }));
        fireEvent.click(within(item('Person 2')).getByRole('button', { name: 'Confirm delete' }));
        await waitFor(() => expect(screen.queryByText('Person 2')).toBeNull());
        expect(screen.queryByRole('alert')).toBeNull();
    });

    it('keeps the row and shows an error when the delete fails', async () => {
        routes.del = () => json(500, { error: 'Failed to delete comment' });
        render(<AdminCommentsPage />);
        await screen.findByText('Person 2');
        fireEvent.click(within(item('Person 2')).getByRole('button', { name: 'Delete' }));
        fireEvent.click(within(item('Person 2')).getByRole('button', { name: 'Confirm delete' }));
        expect((await screen.findByRole('alert')).textContent).toBe('Failed to delete comment');
        expect(screen.getByText('Person 2')).toBeTruthy();
    });

    it('shows an error when the delete request throws', async () => {
        routes.del = () => { throw new Error('offline'); };
        render(<AdminCommentsPage />);
        await screen.findByText('Person 2');
        fireEvent.click(within(item('Person 2')).getByRole('button', { name: 'Delete' }));
        fireEvent.click(within(item('Person 2')).getByRole('button', { name: 'Confirm delete' }));
        expect((await screen.findByRole('alert')).textContent).toBe('Network error. Please try again.');
        expect(screen.getByText('Person 2')).toBeTruthy();
    });

    it('sends a signed-out admin to login when the delete returns 401', async () => {
        routes.del = () => json(401, { error: 'Unauthorized' });
        render(<AdminCommentsPage />);
        await screen.findByText('Person 2');
        fireEvent.click(within(item('Person 2')).getByRole('button', { name: 'Delete' }));
        fireEvent.click(within(item('Person 2')).getByRole('button', { name: 'Confirm delete' }));
        await waitFor(() => expect(push).toHaveBeenCalledWith('/admin/login'));
        expect(screen.getByText('Person 2')).toBeTruthy();
    });

    it('loads the next page and appends it', async () => {
        routes.list = (url) => (url.includes('offset=0')
            ? json(200, { data: [row(3), row(2)], hasMore: true })
            : json(200, { data: [row(1)], hasMore: false }));
        render(<AdminCommentsPage />);
        await screen.findByText('Person 3');
        fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
        await screen.findByText('Person 1');
        expect(global.fetch.mock.calls[1][0]).toBe('/api/admin/comments?limit=50&offset=2');
        expect(screen.getByText('Person 3')).toBeTruthy();
        expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
    });

    it('shows an error when loading more fails and keeps the loaded rows', async () => {
        let calls = 0;
        routes.list = () => (calls++ === 0 ? json(200, { data: [row(2)], hasMore: true }) : json(500, {}));
        render(<AdminCommentsPage />);
        await screen.findByText('Person 2');
        fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
        expect((await screen.findByRole('alert')).textContent).toBe('Comments could not be loaded.');
        expect(screen.getByText('Person 2')).toBeTruthy();
    });

    it('links to the jokes admin page', async () => {
        render(<AdminCommentsPage />);
        await screen.findByText('Person 2');
        expect(screen.getByRole('link', { name: 'Jokes' }).getAttribute('href')).toBe('/admin/jokes');
    });

    it('sends one request for two quick clicks on Load more and disables the button meanwhile', async () => {
        let release;
        routes.list = (url) => {
            if (url.includes('offset=0')) return json(200, { data: [row(3), row(2)], hasMore: true });
            return new Promise((resolve) => { release = () => resolve(json(200, { data: [row(1)], hasMore: false })); });
        };
        render(<AdminCommentsPage />);
        await screen.findByText('Person 3');
        const button = screen.getByRole('button', { name: 'Load more' });
        fireEvent.click(button);
        fireEvent.click(button);
        expect(global.fetch.mock.calls.filter(([url]) => url.includes('offset=2'))).toHaveLength(1);
        expect(button.disabled).toBe(true);
        release();
        await screen.findByText('Person 1');
        expect(screen.getAllByText('Person 1')).toHaveLength(1);
    });

    it('does not render a comment twice when a page returns an id already shown', async () => {
        const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
        routes.list = (url) => (url.includes('offset=0')
            ? json(200, { data: [row(3), row(2)], hasMore: true })
            : json(200, { data: [row(2), row(1)], hasMore: false }));
        render(<AdminCommentsPage />);
        await screen.findByText('Person 3');
        fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
        await screen.findByText('Person 1');
        expect(screen.getAllByText('Person 2')).toHaveLength(1);
        expect(errors).not.toHaveBeenCalled();
        errors.mockRestore();
    });

    it('offers Try again when the first load fails and reloads the first page', async () => {
        let calls = 0;
        routes.list = () => (calls++ === 0 ? json(500, {}) : json(200, { data: [row(1)], hasMore: false }));
        render(<AdminCommentsPage />);
        expect((await screen.findByRole('alert')).textContent).toBe('Comments could not be loaded.');
        fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
        expect(await screen.findByText('Person 1')).toBeTruthy();
        expect(screen.queryByRole('alert')).toBeNull();
        expect(global.fetch.mock.calls[1][0]).toBe('/api/admin/comments?limit=50&offset=0');
    });

    it('sends one request when Load more is clicked twice before React re-renders', async () => {
        routes.list = (url) => (url.includes('offset=0')
            ? json(200, { data: [row(3), row(2)], hasMore: true })
            : new Promise(() => {}));
        render(<AdminCommentsPage />);
        await screen.findByText('Person 3');
        const button = screen.getByRole('button', { name: 'Load more' });
        act(() => {
            fireEvent.click(button);
            fireEvent.click(button);
        });
        expect(global.fetch.mock.calls.filter(([url]) => url.includes('offset=2'))).toHaveLength(1);
    });

    it('shows loading, not the empty state, while Try again is in flight', async () => {
        let release;
        let calls = 0;
        routes.list = () => (calls++ === 0
            ? json(500, {})
            : new Promise((resolve) => { release = () => resolve(json(200, { data: [row(1)], hasMore: false })); }));
        render(<AdminCommentsPage />);
        await screen.findByRole('alert');
        fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
        expect(screen.queryByText('No comments yet.')).toBeNull();
        expect(screen.getByText('Loading comments...')).toBeTruthy();
        release();
        expect(await screen.findByText('Person 1')).toBeTruthy();
    });

    it('does not flash the empty state on the way to the login redirect', async () => {
        routes.list = () => json(401, { error: 'Unauthorized' });
        render(<AdminCommentsPage />);
        await waitFor(() => expect(push).toHaveBeenCalledWith('/admin/login'));
        expect(screen.queryByText('No comments yet.')).toBeNull();
    });

    it('keeps a deleted row gone when a pending Load more page still contains it', async () => {
        let release;
        routes.list = (url) => (url.includes('offset=0')
            ? json(200, { data: [row(3), row(2)], hasMore: true })
            : new Promise((resolve) => { release = () => resolve(json(200, { data: [row(2), row(1)], hasMore: false })); }));
        render(<AdminCommentsPage />);
        await screen.findByText('Person 3');
        fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
        fireEvent.click(within(item('Person 2')).getByRole('button', { name: 'Delete' }));
        fireEvent.click(within(item('Person 2')).getByRole('button', { name: 'Confirm delete' }));
        await waitFor(() => expect(screen.queryByText('Person 2')).toBeNull());
        release();
        await screen.findByText('Person 1');
        expect(screen.queryByText('Person 2')).toBeNull();
    });
});
