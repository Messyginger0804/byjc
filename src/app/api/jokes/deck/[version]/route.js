import { NextResponse } from 'next/server';
import { loadDeck } from '@/lib/jokesDeck';

// Rendered on the first request and served from the cache until a joke write or a day has passed.
// The version is part of the path so that a change of shape can use a new one. GET only: another method
// handler here would make the route dynamic.
export const revalidate = 86400;

export function generateStaticParams() {
    return [];
}

export async function GET(_request, { params }) {
    const { version } = await params;
    if (version !== '1') return NextResponse.json({ error: 'Not found' }, { status: 404 });
    return NextResponse.json(await loadDeck());
}
