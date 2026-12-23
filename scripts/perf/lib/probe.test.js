import { describe, expect, it } from 'vitest';
import { adjustCpu } from './probe.mjs';

describe('adjustCpu', () => {
  it('scales CPU time by what the fixed work cost in the same phase', () => {
    expect(adjustCpu(8, 17)).toBe(8);
    expect(adjustCpu(8, 34)).toBe(4);
  });

  it('has no value without a measurement', () => {
    expect(adjustCpu(null, 17)).toBeNull();
    expect(adjustCpu(8, undefined)).toBeNull();
  });
});
