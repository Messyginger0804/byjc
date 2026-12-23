import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { selectTraces } from './lighthouse-traces.mjs';

const origin = 'https://www.byjc.dev';
const realPrefix = 'www.byjc.dev-blogs-post_2026-12-23_10-00-00';
const trace = (traceEvents = []) => JSON.stringify({ traceEvents });
const makeReport = (prefix, overrides = {}) => ({
  requestedUrl: `${origin}/blogs/post`,
  finalDisplayedUrl: `${origin}/blogs/post`,
  fetchTime: '2026-12-23T10:00:00.000Z',
  categories: { performance: { score: 0.95 } },
  audits: { 'total-blocking-time': { numericValue: 601 } },
  filenamePrefix: prefix,
  ...overrides,
});

const fixture = () => {
  const root = mkdtempSync(path.join(tmpdir(), 'lighthouse-traces-'));
  const input = path.join(root, '.lighthouseci');
  const output = path.join(root, 'private-output');
  mkdirSync(input);
  mkdirSync(output);
  const put = (name, value) => writeFileSync(path.join(input, name), value);
  const putTrace = (name, value = trace()) => writeFileSync(path.join(root, name), value);
  const select = (getLhrFilenamePrefix = (report) => report.filenamePrefix) =>
    selectTraces({ root, outputDir: output, getLhrFilenamePrefix });
  return { root, input, output, put, putTrace, select, cleanup: () => rmSync(root, { recursive: true, force: true }) };
};
const files = (dir) => readdirSync(dir).sort();
const reportName = (id) => `lhr-${id}-1.json`;

describe('selectTraces', () => {
  it('uses a strict 600ms boundary and ignores score-only failures', async () => {
    const f = fixture();
    try {
      f.put(reportName(1), JSON.stringify(makeReport(realPrefix, { audits: { 'total-blocking-time': { numericValue: 600 } } })));
      f.putTrace(`${realPrefix}-0.trace.json`);
      expect(await f.select()).toBe(0);
      expect(files(f.output)).toEqual([]);
    } finally { f.cleanup(); }
  });

  it('uses the real hostname-time prefix while staging under the report stem', async () => {
    const f = fixture();
    try {
      f.put(reportName(2), JSON.stringify(makeReport(realPrefix)));
      f.putTrace(`${realPrefix}-0.trace.json`, trace([{ name: realPrefix }]));
      expect(await f.select()).toBe(1);
      expect(files(f.output)).toEqual(['lhr-2-1.trace.json']);
      expect(JSON.parse(readFileSync(path.join(f.output, 'lhr-2-1.trace.json'), 'utf8'))).toHaveProperty('traceEvents');
    } finally { f.cleanup(); }
  });

  it('accepts a real null extraHeaders value', async () => {
    const f = fixture();
    try {
      f.put(reportName(3), JSON.stringify(makeReport(realPrefix, { configSettings: { extraHeaders: null } })));
      f.putTrace(`${realPrefix}-0.trace.json`);
      expect(await f.select()).toBe(1);
    } finally { f.cleanup(); }
  });

  it('skips a malformed metric without throwing', async () => {
    const f = fixture();
    try {
      f.put(reportName(4), JSON.stringify(makeReport(realPrefix, { audits: { 'total-blocking-time': { numericValue: '601' } } })));
      f.putTrace(`${realPrefix}-0.trace.json`);
      await expect(f.select()).resolves.toBe(0);
      expect(files(f.output)).toEqual([]);
    } finally { f.cleanup(); }
  });

  it('skips a mixed-case marker trace without throwing', async () => {
    const f = fixture();
    try {
      f.put(reportName(5), JSON.stringify(makeReport(realPrefix)));
      f.putTrace(`${realPrefix}-0.trace.json`, JSON.stringify({ traceEvents: [], marker: 'X-VeRcEl-PrOtEcTiOn-ByPaSs' }));
      await expect(f.select()).resolves.toBe(0);
      expect(files(f.output)).toEqual([]);
    } finally { f.cleanup(); }
  });

  it('rejects untrusted reports and unsafe prefixes', async () => {
    const cases = [
      { name: 'origin', report: makeReport(realPrefix, { requestedUrl: 'https://evil.example/a' }), prefix: realPrefix },
      { name: 'headers', report: makeReport(realPrefix, { configSettings: { extraHeaders: { 'x-test': 'value' } } }), prefix: realPrefix },
      { name: 'timestamp', report: makeReport(realPrefix, { fetchTime: 'not-a-date' }), prefix: realPrefix },
      { name: 'path traversal', report: makeReport('../signed-off'), prefix: '../signed-off' },
    ];
    for (const item of cases) {
      const f = fixture();
      try {
        f.put(reportName(6), JSON.stringify(item.report));
        if (item.name !== 'path traversal') f.putTrace(`${item.prefix}-0.trace.json`);
        await expect(f.select()).rejects.toThrow();
        expect(files(f.output)).toEqual([]);
      } finally { f.cleanup(); }
    }
  });

  it('skips every sample sharing a prefix, even when one metric is malformed', async () => {
    const f = fixture();
    try {
      f.put('lhr-7-1.json', JSON.stringify(makeReport(realPrefix)));
      f.put('lhr-7-2.json', JSON.stringify(makeReport(realPrefix, { audits: { 'total-blocking-time': { numericValue: 'bad' } } })));
      f.putTrace(`${realPrefix}-0.trace.json`);
      await expect(f.select()).resolves.toBe(0);
      expect(files(f.output)).toEqual([]);
    } finally { f.cleanup(); }
  });

  it('keeps distinct good spikes while skipping unusable samples', async () => {
    const f = fixture();
    try {
      const second = 'www.byjc.dev-portfolio_2026-12-23_10-00-01';
      f.put('lhr-8-1.json', JSON.stringify(makeReport(realPrefix)));
      f.put('lhr-8-2.json', JSON.stringify(makeReport(second, { audits: { 'total-blocking-time': { numericValue: 900 } } })));
      f.put('lhr-8-3.json', JSON.stringify(makeReport('missing')));
      f.putTrace(`${realPrefix}-0.trace.json`);
      f.putTrace(`${second}-0.trace.json`);
      expect(await f.select()).toBe(2);
      expect(files(f.output)).toEqual(['lhr-8-1.trace.json', 'lhr-8-2.trace.json']);
    } finally { f.cleanup(); }
  });

  it('rejects a bypass marker in a report without copying it', async () => {
    const f = fixture();
    try {
      f.put(reportName(9), JSON.stringify(makeReport(realPrefix, { notes: 'X-VeRcEl-PrOtEcTiOn-ByPaSs' })));
      f.putTrace(`${realPrefix}-0.trace.json`);
      await expect(f.select()).rejects.toThrow();
      expect(files(f.output)).toEqual([]);
    } finally { f.cleanup(); }
  });

  it('rejects symlinked traces', async () => {
    const f = fixture();
    try {
      f.put(reportName(10), JSON.stringify(makeReport(realPrefix)));
      const outside = path.join(f.root, 'outside.trace.json');
      f.putTrace('outside.trace.json');
      symlinkSync(outside, path.join(f.root, `${realPrefix}-0.trace.json`));
      await expect(f.select()).resolves.toBe(0);
      expect(files(f.output)).toEqual([]);
    } finally { f.cleanup(); }
  });
});
