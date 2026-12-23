import { describe, expect, it } from 'vitest';
import { cpuBetween, parseStat } from './proc.mjs';

const snapshot = (ticksMs, threads) => ({ ticksMs, threads: new Map(Object.entries(threads)) });

describe('parseStat', () => {
  it('survives spaces and brackets in the command name', () => {
    const fields = ['S', ...Array(10).fill('0'), '7', '8', '9', '10', '0'];
    expect(parseStat(`42 (next-server (v1) x) ${fields.join(' ')}`)).toEqual({ utime: 7, stime: 8, cutime: 9, cstime: 10 });
  });
});

describe('cpuBetween', () => {
  it('uses the fine count while the threads live', () => {
    expect(cpuBetween(snapshot(100, { a: 50, b: 50 }), snapshot(110, { a: 56, b: 51.5, c: 1 }))).toBe(8.5);
  });

  it('falls back to the tick count when a busy thread has ended', () => {
    expect(cpuBetween(snapshot(1000, { a: 50, b: 950 }), snapshot(1500, { a: 60 }))).toBe(500);
  });
});
