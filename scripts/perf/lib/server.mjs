// Runs the standalone production server the way the Dockerfile's runner stage does.
import { execFile, spawn } from 'node:child_process';
import { closeSync, openSync, readFileSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readdir, rm, utimes } from 'node:fs/promises';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';
import { cpuBetween, cpuSnapshot, rssMb } from './proc.mjs';
import { assertLocalDatabase } from './safety.mjs';

export const HOST = '127.0.0.1';
const running = new Set();
let exitHookInstalled = false;

function killOnExit() {
  if (exitHookInstalled) return;
  exitHookInstalled = true;
  process.on('exit', () => running.forEach((child) => child.kill('SIGKILL')));
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => process.exit(1));
}

export function isPortOpen(port, host = HOST) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host });
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('error', () => resolve(false));
  });
}

const run = promisify(execFile);
const copy = (from, to) => cp(from, to, { recursive: true, verbatimSymlinks: true, force: true });

/** For directories the server only reads: hard links take no space. Copies when the temp dir is on another disk. */
async function link(from, to) {
  await mkdir(to, { recursive: true });
  try {
    await run('cp', ['-a', '--link', '--remove-destination', `${from}/.`, to]);
  } catch {
    await copy(from, to);
  }
}

/**
 * Assembles the build in a scratch directory in the Dockerfile's order (public, standalone, static), so the
 * files the server writes at runtime (prerendered pages, image and data cache) never touch the checkout.
 */
export async function assembleServer(root) {
  const base = await mkdtemp(path.join(tmpdir(), 'byjc-perf-server-'));
  const app = path.join(base, 'app');
  const standalone = path.join(root, '.next/standalone');
  await link(path.join(root, 'public'), path.join(app, 'public'));
  for (const name of await readdir(standalone)) {
    const place = ['node_modules', 'public'].includes(name) ? link : copy;
    await place(path.join(standalone, name), path.join(app, name));
  }
  const next = path.join(app, '.next');
  const pristine = path.join(base, 'pristine-next');
  await copy(next, pristine); // before static/ is added, which reset() leaves alone
  await link(path.join(root, '.next/static'), path.join(next, 'static'));
  return {
    base,
    app,
    /**
     * Back to the state of a fresh deployment. Everything under .next except static/ is replaced, because the
     * server writes rendered pages and data to several places there (server/route-cache, cache/fetch-cache,
     * cache/images) and a page left behind would turn the next cold request into a cache hit. Copying renews
     * file times, so prerendered pages count as just built; `stalePages` are aged past any revalidate time.
     */
    async reset({ stalePages = [] } = {}) {
      for (const name of await readdir(next)) {
        if (name !== 'static') await rm(path.join(next, name), { recursive: true, force: true });
      }
      await copy(pristine, next);
      const old = new Date(Date.now() - 24 * 3600 * 1000);
      for (const page of stalePages) {
        for (const extension of ['html', 'rsc', 'meta']) await utimes(path.join(next, 'server/app', `${page}.${extension}`), old, old);
      }
    },
    remove: () => rm(base, { recursive: true, force: true }),
  };
}

/** Starts the server on 127.0.0.1 and resolves once it listens. No HTTP request is made, so it is still cold. */
export async function startServer({ app, base, port, env }) {
  assertLocalDatabase(env);
  // The browser visits `localhost`, which may also mean ::1: another program listening there would be measured.
  if (await isPortOpen(port) || await isPortOpen(port, '::1')) throw new Error(`Port ${port} is already in use.`);
  killOnExit();
  const logFile = path.join(base, 'server.log');
  const log = openSync(logFile, 'w');
  const startedAt = performance.now();
  const child = spawn(process.execPath, ['server.js'], {
    cwd: app,
    env: { ...env, NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1', PORT: String(port), HOSTNAME: HOST },
    stdio: ['ignore', log, log],
  });
  closeSync(log);
  running.add(child);
  const exited = new Promise((resolve) => { child.once('exit', () => { running.delete(child); resolve(); }); });

  async function stop() {
    child.kill('SIGTERM');
    const ended = await Promise.race([exited.then(() => true), sleep(5000, false, { ref: false })]);
    if (!ended) {
      child.kill('SIGKILL');
      await exited;
    }
    if (await isPortOpen(port)) throw new Error(`Port ${port} is still in use after stopping the server.`);
  }

  while (!(await isPortOpen(port))) {
    if (child.exitCode !== null || performance.now() - startedAt > 20000) {
      await stop().catch(() => {});
      throw new Error(`The server did not start:\n${readFileSync(logFile, 'utf8').slice(-2000)}`);
    }
    await sleep(5);
  }
  const startMs = performance.now() - startedAt;
  await sleep(400); // let start-up work finish before idle memory and CPU are read
  return {
    pid: child.pid,
    port,
    startMs,
    startupCpuMs: cpuSnapshot(child.pid).ticksMs,
    idleRssMb: rssMb(child.pid),
    /** Resolves once the tree has used under 1 ms of CPU in 100 ms, so work after a response is counted. */
    async settle(maxMs = 3000) {
      const deadline = performance.now() + maxMs;
      await sleep(100);
      let previous = cpuSnapshot(child.pid);
      while (performance.now() < deadline) {
        await sleep(100);
        const current = cpuSnapshot(child.pid);
        if (cpuBetween(previous, current) < 1) return;
        previous = current;
      }
    },
    log: () => readFileSync(logFile, 'utf8'),
    stop,
  };
}
