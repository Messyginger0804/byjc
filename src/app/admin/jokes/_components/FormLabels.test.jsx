import React from 'react';
// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const addForm = {
    form: { setup: '', punchline: '' }, setForm: vi.fn(), error: '', submitting: false,
    isOpen: true, open: vi.fn(), close: vi.fn(), handleAdd: vi.fn((e) => e.preventDefault()),
};
vi.mock('../_hooks/useAdminJokes', () => ({ useAddJokeForm: () => addForm }));

import AddJokeForm from './AddJokeForm';
import SearchPanel from './SearchPanel';
import JokeEditForm from './JokeEditForm';

afterEach(() => cleanup());

const makeEditor = (over = {}) => ({
    editForm: { setup: 'S', punchline: 'P' }, setEditForm: vi.fn(), editError: '',
    isSavingEdit: false, saveEdit: vi.fn(), cancelEdit: vi.fn(), ...over,
});

describe('AddJokeForm labels', () => {
    it('names the setup and punchline fields and still submits', () => {
        render(<AddJokeForm onAdded={() => {}} />);
        expect(screen.getByRole('textbox', { name: 'Setup' })).toBeTruthy();
        expect(screen.getByRole('textbox', { name: 'Punchline' })).toBeTruthy();
        fireEvent.submit(screen.getByRole('button', { name: 'Add Joke' }).closest('form'));
        expect(addForm.handleAdd).toHaveBeenCalledTimes(1);
    });
});

describe('SearchPanel labels', () => {
    it('names the search field and still reports typing and search clicks', () => {
        const onSearchTermChange = vi.fn();
        const onSearch = vi.fn();
        render(<SearchPanel searchTerm="" onSearchTermChange={onSearchTermChange} onSearch={onSearch} onClear={() => {}} />);
        fireEvent.change(screen.getByRole('textbox', { name: 'Search jokes' }), { target: { value: 'cat' } });
        expect(onSearchTermChange).toHaveBeenCalledWith('cat');
        fireEvent.click(screen.getByRole('button', { name: 'Search' }));
        expect(onSearch).toHaveBeenCalledTimes(1);
    });
});

describe('JokeEditForm labels', () => {
    it('names the edit fields and still edits and saves', () => {
        const editor = makeEditor();
        render(<JokeEditForm editor={editor} jokeId={7} />);
        fireEvent.change(screen.getByRole('textbox', { name: 'Edit setup' }), { target: { value: 'x' } });
        expect(editor.setEditForm).toHaveBeenCalledTimes(1);
        expect(screen.getByRole('textbox', { name: 'Edit punchline' })).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'Save Edit' }));
        expect(editor.saveEdit).toHaveBeenCalledWith(7);
    });

    it('gives each rendered edit form its own label targets', () => {
        render(<><JokeEditForm editor={makeEditor()} jokeId={1} /><JokeEditForm editor={makeEditor()} jokeId={2} /></>);
        const fields = screen.getAllByRole('textbox', { name: 'Edit setup' });
        expect(fields).toHaveLength(2);
        expect(fields[0].id).not.toBe(fields[1].id);
        expect(fields[0].id).not.toBe('');
    });
});
