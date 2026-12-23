// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';

// eslint-disable-next-line @next/next/no-img-element
vi.mock('next/image', () => ({ default: ({ alt }) => <img alt={alt} /> }));

import ContactForm from './ContactForm';

const answer = (ok, text = 'OK') => ({ ok, status: ok ? 200 : 400, text: async () => text });

beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_EMAILJS_SERVICE_ID', 'service_test');
    vi.stubEnv('NEXT_PUBLIC_EMAILJS_TEMPLATE_ID', 'template_test');
    vi.stubEnv('NEXT_PUBLIC_EMAILJS_PUBLIC_KEY', 'public_test');
    vi.stubGlobal('fetch', vi.fn(async () => answer(true)));
    vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

const VALUES = { Name: 'Ada', 'Contact info (email or phone)': 'ada@example.com', Message: 'Hello, there' };
const fillAndSubmit = () => {
    for (const [label, value] of Object.entries(VALUES)) {
        fireEvent.change(screen.getByLabelText(label), { target: { value } });
    }
    fireEvent.submit(screen.getByRole('button', { name: /send message/i }).closest('form'));
};

describe('ContactForm', () => {
    it('sends EmailJS the same request as its SDK 5.0.3 (sendForm)', async () => {
        render(<ContactForm />);
        fillAndSubmit();
        await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
        const [url, { method, headers, body }] = fetch.mock.calls[0];
        expect(url).toBe('https://api.emailjs.com/api/v1.0/email/send-form');
        expect(method).toBe('POST');
        // None: the browser adds the multipart boundary itself.
        expect(Object.keys(headers ?? {})).toEqual([]);
        expect(body).toBeInstanceOf(FormData);
        expect([...body.entries()]).toEqual([
            ['Name', 'Ada'],
            ['Contact', 'ada@example.com'],
            ['Body', 'Hello, there'],
            ['lib_version', '5.0.3'],
            ['service_id', 'service_test'],
            ['template_id', 'template_test'],
            ['user_id', 'public_test'],
        ]);
        await screen.findByText(/Thank you for your message/);
    });

    it('thanks the visitor after a successful send, empties the form and reports success', async () => {
        const onSuccess = vi.fn();
        render(<ContactForm onSuccess={onSuccess} />);
        fillAndSubmit();
        expect(await screen.findByText('Thank you for your message, I will get back to you ASAP!')).toBeTruthy();
        expect(onSuccess).toHaveBeenCalledTimes(1);
        expect(screen.getByLabelText('Name').value).toBe('');
        expect(screen.getByRole('button', { name: 'Sent! Send another' })).toBeTruthy();
    });

    it.each([
        ['EmailJS refuses the message', () => fetch.mockResolvedValue(answer(false, 'bad request'))],
        ['the network fails', () => fetch.mockRejectedValue(new TypeError('Failed to fetch'))],
        ['the EmailJS keys are missing', () => vi.stubEnv('NEXT_PUBLIC_EMAILJS_PUBLIC_KEY', '')],
    ])('shows an error and keeps the text when %s', async (_name, breakIt) => {
        breakIt();
        const onSuccess = vi.fn();
        render(<ContactForm onSuccess={onSuccess} />);
        fillAndSubmit();
        const text = 'Something went wrong sending your message. Please try again or book an appointment instead.';
        const message = await screen.findByText(text);
        expect(message.closest('[role="alert"]')).toBeTruthy();
        expect(onSuccess).not.toHaveBeenCalled();
        expect(screen.getByLabelText('Message').value).toBe('Hello, there');
        expect(screen.getByRole('button', { name: /send message/i }).disabled).toBe(false);
    });

    it('sends nothing when the EmailJS keys are missing', async () => {
        vi.stubEnv('NEXT_PUBLIC_EMAILJS_SERVICE_ID', '');
        render(<ContactForm />);
        fillAndSubmit();
        await screen.findByText(/Something went wrong/);
        expect(fetch).not.toHaveBeenCalled();
    });

    it('says that it is sending, and blocks a second send meanwhile', async () => {
        let finish;
        fetch.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
        render(<ContactForm />);
        fillAndSubmit();
        expect(await screen.findByText('Sending your message')).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Sending...' }).disabled).toBe(true);
        finish(answer(true));
        await screen.findByText(/Thank you for your message/);
    });

    it('has no axe violations, with and without a message', async () => {
        const { container } = render(<ContactForm />);
        const check = async () => (await axe(container, { rules: { 'color-contrast': { enabled: false } } })).violations;
        expect(await check()).toEqual([]);
        fillAndSubmit();
        await screen.findByText(/Thank you for your message/);
        expect(await check()).toEqual([]);
    });
});
