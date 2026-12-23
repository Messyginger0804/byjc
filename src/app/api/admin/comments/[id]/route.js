import { NextResponse } from 'next/server';
import db from '@/lib/drizzle';
import { comments } from '../../../../../../db/schema.js';
import { eq } from 'drizzle-orm';
import { requireAdminSession } from '@/lib/adminAuth';
import { errorResponse } from '@/lib/apiRequest';
import { purgeComments } from '@/lib/commentCache';

// Seconds. Room for the second purge of purgeComments, which runs after the response.
export const maxDuration = 30;

export async function DELETE(request, { params }) {
    try {
        const authError = await requireAdminSession(request);
        if (authError) return authError;

        const { id } = await params;
        // Strict digits only: parseInt-based helpers accept values like "12abc".
        if (!/^\d+$/.test(id)) return errorResponse('Invalid comment ID', 400);
        const commentId = Number(id);
        if (!Number.isSafeInteger(commentId) || commentId < 1) return errorResponse('Invalid comment ID', 400);

        const deleted = await db.delete(comments)
            .where(eq(comments.id, commentId))
            .returning({ id: comments.id, blog_id: comments.blog_id });

        if (!deleted.length) {
            return NextResponse.json({ error: 'Comment not found' }, { status: 404 });
        }
        purgeComments(deleted[0].blog_id);
        return NextResponse.json({ success: true });
    } catch (err) {
        console.error('[API] Admin comment DELETE error:', err);
        return NextResponse.json({ error: 'Failed to delete comment' }, { status: 500 });
    }
}
