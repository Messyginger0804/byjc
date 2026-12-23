// Corrects CPU time for a busy machine. The same work costs more CPU time while neighbours compete for shared
// cores, caches and clock speed. A child process repeats a fixed piece of work (JSON, strings, gzip: the kind of
// work the server does) during every measured phase, and the server's CPU time is scaled by what that work cost.
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { buildPosts } from './dataset.mjs';

/** Adjusted CPU is "CPU time on a machine where one probe round costs this much". Never change it: old results depend on it. */
const REFERENCE_ROUND_MS = 17;

/** Scales CPU time measured while a probe round cost `roundMs`. */
export function adjustCpu(cpuMs, roundMs) {
  return cpuMs === null || !roundMs ? null : (cpuMs * REFERENCE_ROUND_MS) / roundMs;
}

export async function startProbe() {
  const child = fork(fileURLToPath(import.meta.url), [], { env: { PATH: process.env.PATH } });
  await once(child, 'message');
  return {
    begin: () => child.send('begin'),
    /** Average CPU milliseconds of one round since begin(). */
    async end() {
      const answer = once(child, 'message');
      child.send('end');
      return (await answer)[0].roundMs;
    },
    close: () => child.kill(),
  };
}

function runChild() {
  const posts = buildPosts();
  const round = () => {
    let text = '';
    for (let index = 0; index < 4; index += 1) {
      text = JSON.stringify(JSON.parse(JSON.stringify(posts)).map((post) => ({ ...post, title: post.title + index })));
      text.replace(/[aeiou]/g, (vowel) => vowel.toUpperCase());
    }
    gzipSync(text.slice(0, 60000));
  };
  for (let index = 0; index < 100; index += 1) round(); // compiled before the first measurement

  let active = false;
  let rounds = 0;
  let before;
  const loop = () => {
    if (!active) return;
    round();
    rounds += 1;
    setImmediate(loop);
  };
  process.on('message', (message) => {
    if (message === 'begin') {
      active = true;
      rounds = 0;
      before = process.cpuUsage();
      loop();
    } else {
      active = false;
      const { user, system } = process.cpuUsage(before);
      process.send({ roundMs: (user + system) / 1000 / rounds });
    }
  });
  process.on('disconnect', () => process.exit());
  process.send('ready');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) runChild();
