import { execFile } from 'node:child_process';
import net from 'node:net';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT } from './safety.mjs';

const run = promisify(execFile);

function listen(host) {
  return new Promise((resolve, reject) => {
    const server = net.createServer((socket) => socket.destroy());
    server.once('error', reject);
    server.listen(0, host, () => resolve(server));
  });
}

describe('the browser-test server', () => {
  // The tests visit `localhost`, which may mean either address: a stranger on one of them would get their traffic.
  it.each(['127.0.0.1', '::1'])('refuses a port that another program holds on %s', async (host) => {
    const other = await listen(host);
    try {
      await expect(run(process.execPath, ['scripts/e2e-server.mjs'], {
        cwd: REPO_ROOT,
        timeout: 20_000,
        env: {
          ...process.env,
          // Never build from a unit test.
          E2E_SKIP_BUILD: '1',
          PLAYWRIGHT_PORT: String(other.address().port),
          POSTGRES_URL: '',
          DATABASE_URL: 'postgresql://byjc:byjc@127.0.0.1:9/byjc',
        },
      })).rejects.toMatchObject({ stderr: expect.stringContaining('is already in use') });
    } finally {
      await new Promise((resolve) => other.close(resolve));
    }
  }, 30_000);
});
