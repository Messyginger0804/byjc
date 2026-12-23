import { randomInt } from 'node:crypto';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { assembleServer, HOST, isPortOpen, startServer } from '../../scripts/perf/lib/server.mjs';

export const DATABASE_URL = process.env.DATABASE_URL || 'postgresql://byjc:byjc_dev@127.0.0.1:5432/byjc';

/** Listens on a free port of this machine and returns the port. */
export async function listen(server) {
  server.listen(0, HOST);
  await once(server, 'listening');
  return server.address().port;
}

// Below the range that Linux hands out for port 0: a port from there can go to another program before the server has it.
async function freePort() {
  for (;;) {
    const port = randomInt(20_000, 32_000);
    if (!(await isPortOpen(port)) && !(await isPortOpen(port, '::1'))) return port;
  }
}

async function answers(origin, server) {
  const deadline = Date.now() + 20_000;
  for (;;) {
    const response = await fetch(`${origin}/api/health/live`).catch(() => null);
    if (response?.ok) return;
    if (Date.now() > deadline) throw new Error(`The server at ${origin} does not answer:\n${server.log()}`);
    await sleep(50);
  }
}

/**
 * A second server from the test build, for a test that needs one nobody else uses. `app` is its directory, where it
 * stores pages. It has answered nothing but the health check. Call `close` in a `finally`.
 */
export async function startOwnServer(env = {}) {
  const files = await assembleServer(process.cwd());
  let server;
  const close = async () => {
    await server?.stop();
    await files.remove();
  };
  try {
    const port = await freePort();
    server = await startServer({
      app: files.app,
      base: files.base,
      port,
      // No idle connection closes while a test runs, as in scripts/e2e-server.mjs.
      env: { POSTGRES_URL: '', DATABASE_URL, KEEP_ALIVE_TIMEOUT: '120000', ...env },
    });
    const origin = `http://${HOST}:${port}`;
    await answers(origin, server);
    return { app: files.app, port, origin, close };
  } catch (error) {
    await close();
    throw error;
  }
}
