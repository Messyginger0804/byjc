import { NextResponse } from 'next/server';
import db from '@/lib/drizzle';
import { blogs, comments } from '../../../../../db/schema.js';
import { eq, and, desc, gt, lte, sql } from 'drizzle-orm';
import { commentSchema, validateBody } from '@/lib/schemas';
import { errorResponse, rateLimitByIp, readJsonBody, trustedClientIpErrorResponse } from '@/lib/apiRequest';
import { purgeComments } from '@/lib/commentCache';

// Seconds. Room for the second purge of purgeComments, which runs after the response.
export const maxDuration = 30;

// Hidden form field a person never fills in; bots that fill every input do.
const HONEYPOT_FIELD = 'hp_field';
let decoyId = 0;

export async function GET(request, { params }) {
    try {
        const { blogSlug } = await params;

        const rows = await db.select({
            id: comments.id,
            name: comments.name,
            body: comments.body,
            created_at: comments.created_at,
        })
            .from(comments)
            .innerJoin(blogs, eq(comments.blog_id, blogs.id))
            .where(and(
                eq(blogs.slug, blogSlug),
                eq(blogs.is_published, true),
                lte(blogs.published_at, sql`NOW()`)
            ))
            .orderBy(desc(comments.created_at), desc(comments.id))
            .limit(100);

        return NextResponse.json(rows.reverse());
    } catch (err) {
        console.error('[API] Comments GET error:', err);
        return NextResponse.json({ error: 'Failed to fetch comments' }, { status: 500 });
    }
}

export async function POST(request, { params }) {
    try {
        const { blogSlug } = await params;

        const limited = await rateLimitByIp(request, 'comments');
        if (limited) return limited;

        const parsedJson = await readJsonBody(request);
        if (!parsedJson.ok) return parsedJson.response;
        const validated = await validateBody(commentSchema, parsedJson.value);
        if (!validated.ok) {
            return errorResponse('Validation failed', 400, { errors: validated.errors });
        }
        const { name, body } = validated.value;

        // Honeypot: answer exactly like a created comment but store nothing.
        const trap = parsedJson.value?.[HONEYPOT_FIELD];
        if (trap !== undefined && trap !== null && trap !== '') {
            decoyId -= 1;
            return NextResponse.json(
                { id: decoyId, name, body, created_at: new Date().toISOString() },
                { status: 201 }
            );
        }

        const result = await db.transaction(async (tx) => {
            const blog = await tx.select({ id: blogs.id }).from(blogs).where(and(
                eq(blogs.slug, blogSlug),
                eq(blogs.is_published, true),
                lte(blogs.published_at, sql`NOW()`)
            )).for('share');
            if (!blog.length) return { kind: 'blog-not-found' };

            const blogId = blog[0].id;
            const duplicateKey = JSON.stringify([blogId, name, body]);
            await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${duplicateKey}, 0))`);
            const duplicate = await tx.select({ id: comments.id }).from(comments).where(
                and(
                    eq(comments.blog_id, blogId),
                    eq(comments.name, name),
                    eq(comments.body, body),
                    gt(comments.created_at, sql`NOW() - INTERVAL '60 seconds'`)
                )
            );
            if (duplicate.length) return { kind: 'duplicate' };

            const [created] = await tx.insert(comments).values({
                blog_id: blogId,
                name,
                body,
            }).returning({
                id: comments.id,
                name: comments.name,
                body: comments.body,
                created_at: comments.created_at,
            });
            return { kind: 'created', blogId, comment: created };
        });

        if (result.kind === 'blog-not-found') {
            return NextResponse.json({ error: 'Blog not found' }, { status: 404 });
        }
        if (result.kind === 'duplicate') {
            return NextResponse.json({ error: 'Duplicate comment' }, { status: 409 });
        }

        // The comment is stored: from here on nothing may turn the answer into an error.
        purgeComments(result.blogId);
        return NextResponse.json(result.comment, { status: 201 });
    } catch (err) {
        const ipError = trustedClientIpErrorResponse(err);
        if (ipError) return ipError;
        console.error('[API] Comments POST error:', err);
        return NextResponse.json({ error: 'Failed to create comment' }, { status: 500 });
    }
}
