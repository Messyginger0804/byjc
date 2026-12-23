// CPU and memory of a process tree, read from /proc (Linux only).
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';

const CLOCK_TICK_MS = 1000 / Number(execFileSync('getconf', ['CLK_TCK'], { encoding: 'utf8' }));

function read(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null; // the process or thread ended between listing and reading
  }
}

function list(path) {
  try {
    return readdirSync(path);
  } catch {
    return [];
  }
}

/** Fields of /proc/<pid>/stat after the command name, which may itself contain spaces and brackets. */
export function parseStat(text) {
  const fields = text.slice(text.lastIndexOf(')') + 2).split(' ');
  const [utime, stime, cutime, cstime] = fields.slice(11, 15).map(Number);
  return { utime, stime, cutime, cstime };
}

export function treePids(rootPid) {
  const pids = [rootPid];
  for (let index = 0; index < pids.length; index += 1) {
    for (const thread of list(`/proc/${pids[index]}/task`)) {
      const children = read(`/proc/${pids[index]}/task/${thread}/children`);
      if (children) pids.push(...children.trim().split(/\s+/).filter(Boolean).map(Number));
    }
  }
  return pids;
}

/**
 * CPU counters of the tree. `ticksMs` covers threads and children that already ended but has 10 ms steps;
 * `threads` has nanosecond resolution but only knows the live threads. cpuBetween() combines the two.
 */
export function cpuSnapshot(rootPid) {
  let ticks = 0;
  const threads = new Map();
  for (const pid of treePids(rootPid)) {
    const stat = read(`/proc/${pid}/stat`);
    if (!stat) continue;
    const { utime, stime, cutime, cstime } = parseStat(stat);
    ticks += utime + stime + cutime + cstime;
    for (const thread of list(`/proc/${pid}/task`)) {
      const schedstat = read(`/proc/${pid}/task/${thread}/schedstat`);
      if (schedstat) threads.set(`${pid}/${thread}`, Number(schedstat.split(' ')[0]) / 1e6);
    }
  }
  return { ticksMs: ticks * CLOCK_TICK_MS, threads };
}

/** CPU milliseconds between two snapshots: the fine count, or the tick count when threads ended in between. */
export function cpuBetween(before, after) {
  let fine = 0;
  for (const [thread, ms] of after.threads) fine += ms - (before.threads.get(thread) ?? 0);
  const coarse = after.ticksMs - before.ticksMs;
  // utime and stime are each rounded down, so up to two ticks of difference is rounding, not a lost thread.
  return coarse - fine > 2 * CLOCK_TICK_MS ? coarse : fine;
}

function statusMb(rootPid, field) {
  let kilobytes = 0;
  for (const pid of treePids(rootPid)) {
    const match = new RegExp(`^${field}:\\s+(\\d+) kB`, 'm').exec(read(`/proc/${pid}/status`) || '');
    if (match) kilobytes += Number(match[1]);
  }
  return kilobytes / 1024;
}

export const rssMb = (rootPid) => statusMb(rootPid, 'VmRSS');
export const peakRssMb = (rootPid) => statusMb(rootPid, 'VmHWM');
