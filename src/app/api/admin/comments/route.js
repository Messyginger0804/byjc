import { NextResponse } from 'next/server';
import db from '@/lib/drizzle';
import { blogs, comments } from '../../../../../db/schema.js';
import { desc, eq } from 'drizzle-orm';
import { requireAdminSession } from '@/lib/adminAuth';
import { errorResponse } from '@/lib/apiRequest';

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

// Absent -> fallback; otherwise digits only within [min, max]; null when invalid.
function parseParam(raw, fallback, min, max) {
    if (raw === null) return fallback;
    if (!/^\d+$/.test(raw)) return null;
    const value = Number(raw);
    return Number.isSafeInteger(value) && value >= min && value <= max ? value : null;
}

export async function GET(request) {
    try {
        const authError = await requireAdminSession(request);
        if (authError) return authError;

        const { searchParams } = new URL(request.url);
        const limit = parseParam(searchParams.get('limit'), DEFAULT_LIMIT, 1, MAX_LIMIT);
        if (limit === null) return errorResponse(`limit must be an integer from 1 to ${MAX_LIMIT}`, 400);
        const offset = parseParam(searchParams.get('offset'), 0, 0, Number.MAX_SAFE_INTEGER);
        if (offset === null) return errorResponse('offset must be a non-negative integer', 400);

        // Every comment, including those on unpublished or scheduled posts. Fetch one
        // extra row to know whether another page exists.
        const rows = await db.select({
            id: comments.id,
            name: comments.name,
            body: comments.body,
            created_at: comments.created_at,
            blog_title: blogs.title,
            blog_slug: blogs.slug,
        })
            .from(comments)
            .innerJoin(blogs, eq(comments.blog_id, blogs.id))
            .orderBy(desc(comments.created_at), desc(comments.id))
            .limit(limit + 1)
            .offset(offset);

        return NextResponse.json(
            { data: rows.slice(0, limit), hasMore: rows.length > limit },
            { headers: { 'Cache-Control': 'private, no-store' } }
        );
    } catch (err) {
        console.error('[API] Admin comments GET error:', err);
        return NextResponse.json({ error: 'Failed to fetch comments' }, { status: 500 });
    }
}
