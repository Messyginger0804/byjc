import { NextResponse } from 'next/server';
import { safeCompare } from '@/lib/safeCompare';
import { checkRateLimit, getClientIp, peekRateLimit } from '@/lib/rateLimit';
import { log } from '@/lib/logger';

// Same limits as the admin login limiter. Fixed window: 5 failures per address, and
// the count resets in full 150 seconds (capacity / refillPerSec) after the first
// failure in the window.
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

  const headerSecret = request.headers.get('x-blog-secret');
  const bearerSecret = headerSecret ? null : getBearerToken(request.headers.get('authorization'));
  const providedSecret = headerSecret || bearerSecret;
  const source = headerSecret ? 'header' : bearerSecret ? 'bearer' : 'none';
  const path = requestPath(request);

  let address = null;
  try {
    address = getClientIp(request);
  } catch (error) {
    // Throttling is off for this request; the secret alone decides.
    log('warn', 'blog_api.address_unavailable', { path, error });
  }
  const key = address ? `blogsecret:${address}` : null;
  const logRejection = (reason, extra = {}) =>
    log('warn', 'blog_api.secret_rejected', { address: address || 'unknown', path, source, reason, ...extra });

  if (key) {
    try {
      const state = await peekRateLimit(key, LIMIT);
      if (!state.ok) {
        logRejection('limited');
        return tooManyAttempts(state.retryAfter);
      }
    } catch (error) {
      // Limiter unavailable: fall through to the plain secret check.
      log('warn', 'blog_api.limiter_unavailable', { path, error });
    }
  }

  if (safeCompare(providedSecret, expectedSecret)) return null;

  const reason = providedSecret ? 'wrong' : 'missing';

  if (key) {
    try {
      const result = await checkRateLimit(key, LIMIT);
      if (!result.ok) {
        // A burst got past the peek together: only the first few get an informative 401.
        logRejection(reason, { limited: true });
        return tooManyAttempts(result.retryAfter);
      }
    } catch (error) {
      // Not counted when the limiter is down; the caller still gets 401.
      log('warn', 'blog_api.limiter_unavailable', { path, error });
    }
  }

  logRejection(reason);
  return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
}
