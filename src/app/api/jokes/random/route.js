import { NextResponse } from 'next/server';
import { resolveCorsOrigin } from '@/lib/cors';
import { toPublicJoke } from '@/lib/jokesApi';
import { loadJokes } from '@/lib/jokesDeck';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    const list = await loadJokes();

    const origin = resolveCorsOrigin(request.headers.get('origin'));
    const headers = {
      // A short shared window and nothing stale: longer would repeat one joke to everybody.
      'Cache-Control': 's-maxage=10',
      // Also without a CORS header: a copy made for one origin must not answer another.
      Vary: 'Origin',
      ...(origin ? { 'Access-Control-Allow-Origin': origin } : {}),
    };

    if (list.length === 0) {
      return NextResponse.json(null, { headers });
    }

    return NextResponse.json(toPublicJoke(list[Math.floor(Math.random() * list.length)]), { headers });
  } catch (err) {
    console.error('[API] Random joke GET error:', err);
    return NextResponse.json({ error: 'Failed to fetch random joke' }, { status: 500, headers: { Vary: 'Origin' } });
  }
}

export async function OPTIONS(request) {
  const origin = resolveCorsOrigin(request.headers.get('origin'));
  return new NextResponse(null, {
    status: 204,
    headers: {
      Vary: 'Origin',
      ...(origin ? { 'Access-Control-Allow-Origin': origin } : {}),
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    },
  });
}
