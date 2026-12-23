import { NextResponse } from 'next/server';
import db from '@/lib/drizzle';
import { jokes } from '../../../../db/schema.js';
import { desc, ilike, or, asc, sql } from 'drizzle-orm';
import { requireAdminSession } from '@/lib/adminAuth';
import { jokeSchema } from '@/lib/schemas';
import { rateLimitByIp, readValidatedBody, trustedClientIpErrorResponse } from '@/lib/apiRequest';
import { buildPaginationMeta, escapeLike, parsePagination } from '@/lib/jokesApi';
import { requireBlogApiAuth } from '@/lib/blogApiAuth';
import { revalidateJokes } from '@/lib/jokesDeck';

// Room for the second cache purge after a write (jokesDeck.js).
export const maxDuration = 30;

// Only a request that sends x-blog-secret goes through the shared, throttled check
// (a wrong value counts as a failure; a limited address never gets the privileged
// response). Callers that send no secret are not counted and cost no extra query.
async function hasApiSecret(request) {
    if (!process.env.BLOG_API_SECRET) return false;
    if (!request.headers.get('x-blog-secret')) return false;
    return (await requireBlogApiAuth(request)) === null;
}

export async function GET(request) {
    try {
        // The bulk loader lists existing jokes with the API secret to dedupe.
        if (!(await hasApiSecret(request))) {
            const authError = await requireAdminSession(request);
            if (authError) return authError;
        }

        const url = new URL(request.url);
        const search = url.searchParams.get('search') || '';
        const { page, limit } = parsePagination(url.searchParams);

        const escapedSearch = escapeLike(search);
        const whereClause = search
            ? or(ilike(jokes.setup, `%${escapedSearch}%`), ilike(jokes.punchline, `%${escapedSearch}%`))
            : undefined;

        const [{ total }] = await db
            .select({ total: sql`count(*)::int` })
            .from(jokes)
            .where(whereClause);

        const rows = await db.select({
            id: jokes.id,
            setup: jokes.setup,
            punchline: jokes.punchline,
            jc_starred: jokes.jc_starred,
            top10_rank: jokes.top10_rank,
            created_at: jokes.created_at,
            updated_at: jokes.updated_at,
        }).from(jokes)
          .where(whereClause)
          .orderBy(
              sql`CASE WHEN ${jokes.top10_rank} IS NULL THEN 1 ELSE 0 END`,
              asc(jokes.top10_rank),
              desc(jokes.jc_starred),
              desc(jokes.created_at),
              // Rows inserted together share created_at: without this, pages could overlap or skip.
              desc(jokes.id)
          )
          .limit(limit)
          .offset((page - 1) * limit);

        return NextResponse.json({
            data: rows,
            meta: buildPaginationMeta({ page, limit, total }),
        }, { headers: { 'Cache-Control': 'private, no-store' } });
    } catch (err) {
        console.error('[API] Jokes GET error:', err);
        return NextResponse.json({ error: 'Failed to fetch jokes' }, { status: 500 });
    }
}

export async function POST(request) {
    try {
        if (!(await hasApiSecret(request))) {
            const authError = await requireAdminSession(request);
            if (authError) return authError;

            const limited = await rateLimitByIp(request, 'jokes');
            if (limited) return limited;
        }

        const body = await readValidatedBody(request, jokeSchema);
        if (!body.ok) return body.response;
        const { setup, punchline } = body.value;

        const [inserted] = await db.insert(jokes).values({
            setup,
            punchline,
        }).returning({
            id: jokes.id,
            setup: jokes.setup,
            punchline: jokes.punchline,
            jc_starred: jokes.jc_starred,
            top10_rank: jokes.top10_rank,
            created_at: jokes.created_at,
            updated_at: jokes.updated_at,
        });

        revalidateJokes();
        return NextResponse.json(inserted, { status: 201 });
    } catch (err) {
        const ipError = trustedClientIpErrorResponse(err);
        if (ipError) return ipError;
        console.error('[API] Jokes POST error:', err);
        return NextResponse.json({ error: 'Failed to create joke' }, { status: 500 });
    }
}
