import { NextResponse } from 'next/server';
import { errorResponse } from '@/lib/apiRequest';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { contactSchema, validateBody } from '@/lib/schemas';
import { log } from '@/lib/logger';

export const runtime = 'nodejs';
const MAX_BODY_BYTES = 32 * 1024;

function hasSameOrigin(request) {
    const origin = request.headers.get('origin');
    if (!origin || !URL.canParse(origin)) return false;
    const url = new URL(origin);
    // Next can reconstruct request.url from its internal bind address. Host is
    // the original browser destination; do not trust arbitrary forwarded hosts.
    return ['http:', 'https:'].includes(url.protocol)
        && url.origin === origin
        && url.host === request.headers.get('host');
}

// Bound the stream itself: Content-Length is not trustworthy and can be absent.
async function readContactBody(request) {
    if (!request.body) return { response: errorResponse('Invalid JSON', 400) };
    const reader = request.body.getReader();
    const chunks = [];
    let size = 0;
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            size += value.byteLength;
            if (size > MAX_BODY_BYTES) {
                await reader.cancel();
                return { response: errorResponse('Message too large', 413) };
            }
            chunks.push(Buffer.from(value));
        }
        return { value: JSON.parse(Buffer.concat(chunks).toString('utf8')) };
    } catch {
        return { response: errorResponse('Invalid JSON', 400) };
    } finally {
        reader.releaseLock();
    }
}

export async function POST(request) {
    // This is a browser form, not a public mail relay. Reject cross-origin posts.
    if (!hasSameOrigin(request)) {
        return errorResponse('Forbidden', 403);
    }
    if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
        return errorResponse('Expected JSON', 415);
    }
    const key = process.env.RESEND_API_KEY;
    const from = process.env.CONTACT_EMAIL_FROM;
    const to = process.env.CONTACT_EMAIL_TO;
    const isVercel = Boolean(process.env.VERCEL) && process.env.VERCEL !== '0';
    const nonProductionVercel = isVercel && process.env.VERCEL_ENV !== 'production';
    if (!key || !from || !to || nonProductionVercel || process.env.VERCEL_ENV === 'preview') {
        return errorResponse('Contact form is temporarily unavailable', 503);
    }

    try {
        const limit = await checkRateLimit(`contact:${getClientIp(request)}`, {
            capacity: 3,
            refillPerSec: 3 / 600,
            failOpenOnMissingTable: false,
        });
        if (!limit.ok) {
            return NextResponse.json({ error: 'Too many messages. Please try again later.' }, {
                status: 429,
                headers: { 'Retry-After': String(limit.retryAfter) },
            });
        }
        const parsed = await readContactBody(request);
        if (parsed.response) return parsed.response;
        const validated = await validateBody(contactSchema, parsed.value);
        if (!validated.ok) return errorResponse('Validation failed', 400, { errors: validated.errors });
        if (parsed.value.hp_field !== undefined && parsed.value.hp_field !== null && parsed.value.hp_field !== '') {
            return NextResponse.json({ ok: true });
        }
        const { name, contact, message } = validated.value;
        const response = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
                from,
                to: [to],
                subject: 'New message from byjc.dev',
                // Visitor input is plain text, never HTML, headers or recipients.
                text: `Name: ${name}\nContact: ${contact}\n\n${message}`,
            }),
            signal: AbortSignal.timeout(10000),
            cache: 'no-store',
        });
        if (!response.ok) {
            // Do not log provider bodies: they can contain credentials or message data.
            log('error', 'contact.send_failed', { status: response.status });
            return errorResponse('Unable to send your message', 502);
        }
        const result = await response.json();
        if (typeof result?.id !== 'string' || !result.id) {
            log('error', 'contact.invalid_provider_response');
            return errorResponse('Unable to send your message', 502);
        }
        return NextResponse.json({ ok: true });
    } catch {
        // No raw exceptions or form contents in logs or browser responses.
        log('error', 'contact.unavailable');
        return errorResponse('Contact form is temporarily unavailable', 503);
    }
}
