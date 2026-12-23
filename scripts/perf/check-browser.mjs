// Proves that the bench browser can reach `localhost` and nothing else. Loopback addresses and a closed port
// only, so it contacts no other machine even if the resolver rule were wrong.
import net from 'node:net';
import { launchBrowser } from './lib/browser.mjs';

/** A port that was free a moment ago, so nothing answers on it. */
const closedPort = () => new Promise((resolve) => {
  const server = net.createServer().listen(0, '127.0.0.1', () => {
    const { port } = server.address();
    server.close(() => resolve(port));
  });
});

const port = await closedPort();
const CASES = [
  [`http://localhost:${port}/`, 'ERR_CONNECTION_REFUSED'], // resolved, then nothing listens there
  [`http://127.0.0.1:${port}/`, 'ERR_NAME_NOT_RESOLVED'], // any other name is refused before connecting
  [`http://127.0.0.2:${port}/`, 'ERR_NAME_NOT_RESOLVED'],
];

const browser = await launchBrowser();
try {
  const page = await browser.newPage();
  for (const [url, expected] of CASES) {
    const message = await page.goto(url).then(() => 'loaded', (error) => error.message.split('\n')[0]);
    const ok = message.includes(expected);
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${url} -> ${message}`);
    if (!ok) process.exitCode = 1;
  }
} finally {
  await browser.close();
}
