import { NextResponse } from 'next/server';
import { safeCompare } from '@/lib/safeCompare';
import { checkRateLimit, getClientIp, peekRateLimit } from '@/lib/rateLimit';
import { log } from '@/lib/logger';

// Same shape as the admin login limiter: 5 wrong secrets, then one token back every
// 30 seconds (a limited address is free again after at most 150 seconds).
const LIMIT = { capacity: 5, refillPerSec: 1 / 30 };

function getBearerToken(headerValue) {
  if (!headerValue?.startsWith('Bearer ')) {
    return null;
  }

  return headerValue.slice('Bearer '.length).trim();
}

function requestPath(request) {
  try {
    return new URL(request.url).pathname;
  } catch {
    return 'unknown';
  }
}

function tooManyAttempts(retryAfter) {
  return NextResponse.json(
    { error: 'Too many failed attempts. Please try again later.' },
    { status: 429, headers: { 'Retry-After': String(retryAfter) } }
  );
}

/**
 * Checks the blog API secret (`x-blog-secret` header or `Authorization: Bearer`).
 * Resolves to null when allowed, otherwise to the response to return.
 *
 * Wrong or missing secrets consume a token from `blogsecret:<address>`; once that
 * bucket is empty the address gets 429 whatever it sends, so it cannot keep testing
 * secrets. A correct secret never consumes. If the address lookup or the limiter
 * fails, the check still decides on the secret alone (never a 5xx from the limiter).
 */
export async function requireBlogApiAuth(request) {
  const expectedSecret = process.env.BLOG_API_SECRET;

  if (!expectedSecret) {
    return NextResponse.json(
      { error: 'Blog API secret is not configured.' },
      { status: 500 }
    );
  }

  let address = null;
  try {
    address = getClientIp(request);
  } catch {
    address = null;
  }
  const key = address ? `blogsecret:${address}` : null;

  if (key) {
    try {
      const state = await peekRateLimit(key, LIMIT);
      if (!state.ok) return tooManyAttempts(state.retryAfter);
    } catch {
      // Limiter unavailable: fall through to the plain secret check.
    }
  }

  const headerSecret = request.headers.get('x-blog-secret');
  const bearerSecret = headerSecret ? null : getBearerToken(request.headers.get('authorization'));
  const providedSecret = headerSecret || bearerSecret;

  if (safeCompare(providedSecret, expectedSecret)) return null;

  log('warn', 'blog_api.secret_rejected', {
    address: address || 'unknown',
    path: requestPath(request),
    source: headerSecret ? 'header' : bearerSecret ? 'bearer' : 'none',
    reason: providedSecret ? 'wrong' : 'missing',
  });

  if (key) {
    try {
      await checkRateLimit(key, LIMIT);
    } catch {
      // Not counted when the limiter is down; the caller still gets 401.
    }
  }

  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
}
