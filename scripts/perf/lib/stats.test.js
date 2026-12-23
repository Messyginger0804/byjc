import { describe, expect, it } from 'vitest';
import { compareValues, percentile, spread, spreadAll } from './stats.mjs';

describe('percentile', () => {
  it('interpolates between the closest ranks', () => {
    expect(percentile([10, 20, 30, 40], 50)).toBe(25);
    expect(percentile([10, 20, 30, 40], 0)).toBe(10);
    expect(percentile([10, 20, 30, 40], 100)).toBe(40);
    expect(percentile([1, 2, 3, 4, 5], 90)).toBeCloseTo(4.6);
  });

  it('has no value for an empty sample', () => {
    expect(percentile([], 50)).toBeNull();
  });
});

describe('spread', () => {
  it('reports the median and range without depending on order or missing values', () => {
    expect(spread([9, 1, null, 5])).toEqual({ median: 5, min: 1, max: 9, n: 3 });
    expect(spread([null, undefined])).toBeNull();
  });

  it('collapses nested samples key by key', () => {
    expect(spreadAll([{ a: 1, b: { c: 2 } }, { a: 3, b: { c: 4 } }])).toEqual({
      a: { median: 2, min: 1, max: 3, n: 2 },
      b: { c: { median: 3, min: 2, max: 4, n: 2 } },
    });
  });
});

describe('compareValues', () => {
  it('reads lower as better by default and higher as better for throughput', () => {
    expect(compareValues(200, 50)).toEqual({ timesBetter: 4, percentReduction: 75 });
    expect(compareValues(100, 400, true)).toEqual({ timesBetter: 4, percentReduction: -300 });
  });

  it('shows a regression as less than one', () => {
    expect(compareValues(50, 100)).toEqual({ timesBetter: 0.5, percentReduction: -100 });
  });

  it('handles zero and missing values without inventing a ratio', () => {
    expect(compareValues(3, 0)).toEqual({ timesBetter: Infinity, percentReduction: 100 });
    expect(compareValues(0, 0)).toEqual({ timesBetter: 1, percentReduction: 0 });
    expect(compareValues(0, 3)).toEqual({ timesBetter: 0, percentReduction: null });
    expect(compareValues(null, 3)).toEqual({ timesBetter: null, percentReduction: null });
  });
});
