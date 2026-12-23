// Closed-loop HTTP load: a fixed number of keep-alive connections, each sending its next request only after
// the previous response ended.
import http from 'node:http';
import { HOST } from './server.mjs';
import { percentile, round } from './stats.mjs';

const TIMEOUT_MS = 15000;

/**
 * One request, a GET unless `method` says otherwise. Bodies are never decompressed, and are returned only with
 * `keepBody`; wireBytes counts everything read from the socket for the answer.
 */
export function request({ port, path, agent, headers = {}, method = 'GET', body, keepBody = false }) {
  return new Promise((resolve, reject) => {
    const startedAt = performance.now();
    let firstByteAt = 0;
    let bytesBefore = 0;
    let bodyBytes = 0;
    const chunks = [];
    const req = http.request({
      host: HOST,
      port,
      path,
      method,
      agent,
      timeout: TIMEOUT_MS,
      headers: {
        Accept: '*/*',
        'Accept-Encoding': 'br, gzip',
        'User-Agent': 'byjc-perf',
        ...(body ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } : {}),
        ...headers,
      },
    }, (res) => {
      firstByteAt = performance.now();
      res.on('data', (chunk) => {
        bodyBytes += chunk.length;
        if (keepBody) chunks.push(chunk);
      });
      res.on('error', reject);
      res.on('end', () => resolve({
        status: res.statusCode,
        headers: res.headers,
        latencyMs: performance.now() - startedAt,
        ttfbMs: firstByteAt - startedAt,
        bodyBytes,
        wireBytes: req.socket.bytesRead - bytesBefore,
        ...(keepBody ? { body: Buffer.concat(chunks) } : {}),
      }));
    });
    req.on('socket', (socket) => { bytesBefore = socket.bytesRead; });
    req.on('timeout', () => req.destroy(new Error(`No response from ${path} in ${TIMEOUT_MS} ms`)));
    req.on('error', reject);
    req.end(body);
  });
}

export function createAgent(concurrency) {
  return new http.Agent({ keepAlive: true, maxSockets: concurrency, maxFreeSockets: concurrency });
}

/** Runs until `durationMs` has passed or `maxRequests` were sent, then waits for the open requests. */
export async function runLoad({ port, path, concurrency, durationMs = Infinity, maxRequests = Infinity, expectStatus = 200, agent }) {
  const ownAgent = agent ?? createAgent(concurrency);
  const latencies = [];
  const ttfbs = [];
  const totals = { errors: 0, wireBytes: 0, bodyBytes: 0 };
  let sent = 0;
  const cpuBefore = process.cpuUsage();
  const startedAt = performance.now();
  const deadline = startedAt + durationMs;

  async function worker() {
    while (sent < maxRequests && performance.now() < deadline) {
      sent += 1;
      try {
        const result = await request({ port, path, agent: ownAgent });
        if (result.status !== expectStatus) totals.errors += 1;
        latencies.push(result.latencyMs);
        ttfbs.push(result.ttfbMs);
        totals.wireBytes += result.wireBytes;
        totals.bodyBytes += result.bodyBytes;
      } catch {
        totals.errors += 1;
      }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  const elapsedMs = performance.now() - startedAt;
  const cpu = process.cpuUsage(cpuBefore);
  if (!agent) ownAgent.destroy();
  latencies.sort((a, b) => a - b);
  ttfbs.sort((a, b) => a - b);
  const count = latencies.length;
  return {
    requests: count,
    errors: totals.errors,
    rps: round((count / elapsedMs) * 1000, 1),
    p50Ms: round(percentile(latencies, 50)),
    p90Ms: round(percentile(latencies, 90)),
    p99Ms: round(percentile(latencies, 99)),
    maxMs: round(latencies.at(-1)),
    ttfbP50Ms: round(percentile(ttfbs, 50)),
    wireBytes: count ? totals.wireBytes / count : null,
    bodyBytes: count ? totals.bodyBytes / count : null,
    // Near 100 means the generator, not the server, set the throughput and latency.
    generatorCpuPercent: round(((cpu.user + cpu.system) / 1000 / elapsedMs) * 100, 1),
  };
}
