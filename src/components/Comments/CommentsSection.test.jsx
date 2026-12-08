import React from 'react';
// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import CommentsSection from './CommentsSection';

const json = (status, data) => ({ ok: status >= 200 && status < 300, status, json: async () => data });
let postResult;

beforeEach(() => {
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
