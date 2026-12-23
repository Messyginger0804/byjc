import { NextResponse } from 'next/server';
import { FEATURED_SLOT_MAIN } from '@/lib/constants';
import { resolveCorsOrigin } from '@/lib/cors';
import { listVisible } from '@/lib/publishedPosts';

export async function GET(request) {
    const origin = resolveCorsOrigin(request.headers.get('origin'));
    try {
        const { posts } = await listVisible(Date.now());
        const blog = posts.find((post) => post.featured_slot === FEATURED_SLOT_MAIN);

        if (!blog) {
            return NextResponse.json({ error: 'No blog of the month set' }, {
                status: 404,
                headers: corsHeaders(origin),
            });
        }

        return NextResponse.json(
            {
                title: blog.title,
                url: `https://www.byjc.dev/blogs/${blog.slug}`,
                snippet: blog.description,
                image: blog.image_url,
                tags: Array.isArray(blog.tags) ? blog.tags : [],
            },
            { headers: corsHeaders(origin) }
        );
    } catch (err) {
        console.error('[blog-of-the-month] error:', err);
        return NextResponse.json({ error: 'Internal server error' }, {
            status: 500,
            headers: corsHeaders(origin),
        });
    }
}

export async function OPTIONS(request) {
    const origin = resolveCorsOrigin(request.headers.get('origin'));
    return new NextResponse(null, { status: 204, headers: corsHeaders(origin) });
}

function corsHeaders(origin) {
    return {
        ...(origin ? { 'Access-Control-Allow-Origin': origin } : {}),
        // Also without a CORS header: a copy made for one origin must not answer another.
        Vary: 'Origin',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
    };
}
