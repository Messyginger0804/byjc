import React from 'react';
// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('./_hooks/useAdminJokes', () => ({
    useAdminJokes: () => ({
        fetchJokes: vi.fn(), searchTerm: '', setSearchTerm: vi.fn(), debouncedSearch: '',
        draftTop10Ids: [], filteredJokes: [], draftTop10Jokes: [], handleLogout: vi.fn(),
    }),
    useJokeEditor: () => ({ editingId: null }),
}));
vi.mock('./_components/SearchPanel', () => ({ default: () => null }));
vi.mock('./_components/AddJokeForm', () => ({ default: () => null }));
vi.mock('./_components/JokeCard', () => ({ default: () => null }));
vi.mock('./_components/Top10Panel', () => ({ default: () => null }));

import AdminJokesPage from './page';

afterEach(() => cleanup());

describe('admin jokes page', () => {
    it('links to the comments moderation page', () => {
        render(<AdminJokesPage />);
        expect(screen.getByRole('link', { name: 'Comments' }).getAttribute('href')).toBe('/admin/comments');
    });
});
