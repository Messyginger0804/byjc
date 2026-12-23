import { describe, expect, it } from 'vitest';
import { ratioCells, renderReport } from './tables.mjs';

const result = (label, cpu) => ({
  label,
  startedAt: '2026-01-01T00:00:00.000Z',
  environment: { commit: 'abcdef0123456', loadAverageAtStart: [1, 1, 1] },
  routes: {
    '/': {
      headers: { warm: { status: 200, 'cache-control': 's-maxage=300' } },
      c32: { cpuMsPerRequest: { median: cpu, min: cpu - 1, max: cpu + 1, n: 3 }, rps: { median: 1000 / cpu, min: 1, max: 2, n: 3 } },
    },
  },
});

describe('ratioCells', () => {
  it('formats improvements, removals and unknowns', () => {
    expect(ratioCells({ median: 10 }, { median: 4 })).toEqual(['2.50x', '60.0%']);
    expect(ratioCells(5, 0)).toEqual(['to zero', '100.0%']);
    expect(ratioCells(null, 4)).toEqual(['n/a', 'n/a']);
  });
});

describe('renderReport', () => {
  it('compares two results', () => {
    const report = renderReport(result('before', 10), result('after', 2));
    expect(report).toContain('| Route | Before | After | Times lower | Reduction |');
    expect(report).toContain('| / | 10 (9 to 11) | 2 (1 to 3) | 5.00x | 80.0% |');
  });

  it('warns when the machine was not equally busy', () => {
    const withProbe = (data, ms) => ({ ...data, probeMs: { median: ms, min: ms, max: ms, n: 3 } });
    const report = (after) => renderReport(withProbe(result('before', 10), 17), withProbe(result('after', 10), after));
    expect(report(22)).toContain('not equally busy');
    expect(report(17.5)).not.toContain('not equally busy');
  });

  it('prints absolute numbers for one result', () => {
    const report = renderReport(result('baseline', 10));
    expect(report).toContain('| / | 10 (9 to 11) |');
    expect(report).not.toContain('Before');
  });
});
