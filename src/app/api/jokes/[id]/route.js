import { NextResponse } from 'next/server';
import db from '@/lib/drizzle';
import { jokes } from '../../../../../db/schema.js';
import { eq, sql } from 'drizzle-orm';
import { requireAdminSession } from '@/lib/adminAuth';
import { errorResponse, parsePositiveInt, readJsonBody } from '@/lib/apiRequest';
import { parseJokeEdit } from '@/lib/jokesApi';
import { revalidateJokes } from '@/lib/jokesDeck';

// Room for the second cache purge after a write (jokesDeck.js).
export const maxDuration = 30;

export async function PATCH(request, { params }) {
    try {
        const authError = await requireAdminSession(request);
        if (authError) return authError;

        const { id } = await params;

        const parsedBody = await readJsonBody(request);
        if (!parsedBody.ok) return parsedBody.response;

        const edit = parseJokeEdit(parsedBody.value);
        if (!edit.ok) return errorResponse(edit.error, 400);

        const jokeId = parsePositiveInt(id);
        if (jokeId === null) return errorResponse('Invalid joke ID', 400);

        const updated = await db.update(jokes)
            .set({
                setup: edit.value.setup,
                punchline: edit.value.punchline,
                updated_at: sql`NOW()`,
            })
            .where(eq(jokes.id, jokeId))
            .returning({
                id: jokes.id,
                setup: jokes.setup,
                punchline: jokes.punchline,
                jc_starred: jokes.jc_starred,
                top10_rank: jokes.top10_rank,
                created_at: jokes.created_at,
                updated_at: jokes.updated_at,
            });

        if (!updated.length) {
            return NextResponse.json({ error: 'Joke not found' }, { status: 404 });
        }

        revalidateJokes();
        return NextResponse.json(updated[0]);
    } catch (err) {
        console.error('[API] Joke PATCH error:', err);
        return NextResponse.json({ error: 'Failed to update joke' }, { status: 500 });
    }
}

export async function DELETE(request, { params }) {
    try {
        const authError = await requireAdminSession(request);
        if (authError) return authError;

        const { id } = await params;
        const jokeId = parsePositiveInt(id);
        if (jokeId === null) return errorResponse('Invalid joke ID', 400);

        const deleted = await db.delete(jokes)
            .where(eq(jokes.id, jokeId))
            .returning({ id: jokes.id });

        if (!deleted.length) {
            return NextResponse.json({ error: 'Joke not found' }, { status: 404 });
        }
        revalidateJokes();
        return NextResponse.json({ success: true });
    } catch (err) {
        console.error('[API] Joke DELETE error:', err);
        return NextResponse.json({ error: 'Failed to delete joke' }, { status: 500 });
    }
}
