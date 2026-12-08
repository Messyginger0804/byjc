// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import RootError from './error';

afterEach(cleanup);

describe('app/error.js', () => {
    it('shows a retry button that calls the retry function Next passes in', () => {
        const retry = vi.fn();
        render(<RootError error={new Error('x')} retry={retry} reset={vi.fn()} />);
        fireEvent.click(screen.getByRole('button', { name: /try again/i }));
        expect(retry).toHaveBeenCalledTimes(1);
    });

    it('does not show the error message, stack or digest to visitors', () => {
        const error = Object.assign(new Error('password authentication failed for user byjc'), { digest: 'abc123' });
        const { container } = render(<RootError error={error} retry={vi.fn()} />);
        expect(container.textContent).not.toContain('password authentication');
        expect(container.textContent).not.toContain('abc123');
        expect(container.textContent).not.toContain('error.js');
        expect(screen.getByRole('alert')).toBeTruthy();
    });
});
