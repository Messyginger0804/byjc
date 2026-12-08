// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

import AdminLoginPage from './page';

afterEach(cleanup);

describe('admin login', () => {
    it('ties the password label to its input', () => {
        render(<AdminLoginPage />);
        const input = screen.getByLabelText('Password');
        expect(input.tagName).toBe('INPUT');
        expect(input.getAttribute('type')).toBe('password');
    });
});
