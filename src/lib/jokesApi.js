import { parsePositiveInt } from '@/lib/apiRequest';
import { jokeSchema } from '@/lib/schemas';

const MAX_STAGED_JOKES = 15;
export const TOP_TEN_SIZE = 10;

/**
 * Escape LIKE metacharacters so user input can't inject wildcards.
 * Note: backslash escaping is PostgreSQL-specific (requires standard_conforming_strings=on).
 */
export function escapeLike(str) {
    return str.replace(/[%_\\]/g, '\\$&');
}

/** Page/limit query params with defaults (1 / 50) and a 200 cap. */
export function parsePagination(searchParams) {
    const page = Math.max(1, parseInt(searchParams.get('page'), 10) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(searchParams.get('limit'), 10) || 50));
    return { page, limit };
}

/** Pagination meta block for list responses. */
export function buildPaginationMeta({ page, limit, total }) {
    const count = total || 0;
    return { page, limit, total: count, pages: Math.ceil(count / limit) };
}

/**
 * Validate and de-duplicate staged top-10 ids (order preserved).
 * Returns `{ ok: true, ids }` or `{ ok: false, error }`.
 */
export function parseTopTenIds(body) {
    if (!Array.isArray(body?.jokeIds)) {
        return { ok: false, error: 'jokeIds must be an array.' };
    }
    const incoming = body.jokeIds;
    if (incoming.length > MAX_STAGED_JOKES) {
        return { ok: false, error: `You can only stage up to ${MAX_STAGED_JOKES} jokes before saving.` };
    }

    const ids = new Set();
    for (const value of incoming) {
        const parsed = parsePositiveInt(value);
        if (parsed === null) {
            return { ok: false, error: 'jokeIds must contain valid positive integers.' };
        }
        ids.add(parsed);
    }
    return { ok: true, ids: [...ids] };
}

/**
 * Validate the setup/punchline of an edit payload with the same rules (`jokeSchema`) used when creating a joke.
 * Returns `{ ok: true, value: { setup, punchline } }` (trimmed) or `{ ok: false, error }`.
 */
export function parseJokeEdit(payload) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { ok: false, error: 'Invalid joke payload' };
    }
    const isText = (v) => typeof v === 'string' && v.trim() !== '';
    if (!isText(payload.setup)) return { ok: false, error: 'Setup is required' };
    if (!isText(payload.punchline)) return { ok: false, error: 'Punchline is required' };
    try {
        const { setup, punchline } = jokeSchema.validate(payload, { stripUnknown: true });
        return { ok: true, value: { setup, punchline } };
    } catch (err) {
        return { ok: false, error: (err.errors || [err.message]).join('; ') };
    }
}

/** Public shape for the random-joke endpoint. */
export function toPublicJoke(joke) {
    const isOneLiner = !joke.punchline || joke.punchline.trim() === '';
    return {
        setup: joke.setup,
        punchline: isOneLiner ? null : joke.punchline,
        isOneLiner,
    };
}
