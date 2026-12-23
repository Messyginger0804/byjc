// Runs once when the server starts (the Next.js instrumentation file).
import { log } from '@/lib/logger';

const ATTEMPTS = 10;
const PAUSE_MS = 1000;

// A build without a database prerenders the home page without posts, for one second. Only a request for the document
// renews that copy: a prefetch, which is all a click on a Home link sends, is answered from it until then. So the
// server asks for the document itself. Not awaited by `register`, because the server is not listening yet.
async function warmHomePage() {
  const url = `http://127.0.0.1:${process.env.PORT || 3000}/`;
  let reason;
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
    try {
      const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
      await response.arrayBuffer();
      // The copy of a build without a database is stored for one second, and for three once a read for it has failed
      // (Next delays the next try); a renewed one is stored for longer.
      reason = `status ${response.status}, cache-control ${response.headers.get('cache-control')}`;
      if (response.ok && !/^s-maxage=[123],/.test(response.headers.get('cache-control') ?? '')) return;
    } catch (error) {
      reason = error.message;
    }
  }
  log('warn', 'home.warm.failed', { reason });
}

// Switched on by the Dockerfile, whose build has no database.
export function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.WARM_HOME_PAGE === '1') void warmHomePage();
}
