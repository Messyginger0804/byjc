// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const sendForm = vi.hoisted(() => vi.fn());
const toastStyles = vi.hoisted(() => ({ loaded: false }));
vi.mock('@emailjs/browser', () => ({ default: { sendForm } }));
vi.mock('react-toastify/dist/ReactToastify.css', () => { toastStyles.loaded = true; return {}; });
// eslint-disable-next-line @next/next/no-img-element
vi.mock('next/image', () => ({ default: ({ alt }) => <img alt={alt} /> }));

import ContactForm from './ContactForm';

afterEach(() => { cleanup(); sendForm.mockReset(); });

const fillAndSubmit = () => {
    for (const label of ['Name', 'Contact info (email or phone)', 'Message']) {
        fireEvent.change(screen.getByLabelText(label), { target: { value: 'x' } });
    }
    fireEvent.submit(screen.getByRole('button', { name: /send message/i }).closest('form'));
};

describe('ContactForm messages', () => {
    it('loads the toast stylesheet so messages are styled', () => {
        render(<ContactForm />);
        expect(toastStyles.loaded).toBe(true);
    });

    it('shows a thank-you message after a successful send', async () => {
        sendForm.mockResolvedValue({});
        const onSuccess = vi.fn();
        render(<ContactForm onSuccess={onSuccess} />);
        fillAndSubmit();
        expect(await screen.findByText(/Thank you for your message/)).toBeTruthy();
        expect(onSuccess).toHaveBeenCalled();
    });

    it('shows an error message when sending fails', async () => {
        sendForm.mockRejectedValue(new Error('nope'));
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        render(<ContactForm />);
        fillAndSubmit();
        await waitFor(() => expect(screen.getByText(/Something went wrong sending your message/)).toBeTruthy());
        err.mockRestore();
    });
});
