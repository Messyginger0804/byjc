import { describe, expect, it } from 'vitest';
import { clamp, damp, perspective, smoothstep, transform } from './math';

const expectClose = (actual, expected) => {
  expect(actual).toHaveLength(expected.length);
  actual.forEach((value, i) => expect(value).toBeCloseTo(expected[i], 12));
};

describe('scalar helpers', () => {
  it('clamps to both ends', () => {
    expect([clamp(-1, 0, 1), clamp(0.4, 0, 1), clamp(2, 0, 1)]).toEqual([0, 0.4, 1]);
  });

  it('damps by the same amount in one long step as in many short ones', () => {
    let x = 0;
    for (let i = 0; i < 4; i++) x = damp(x, 1, 3, 0.01);
    expect(x).toBeCloseTo(damp(0, 1, 3, 0.04), 12);
    expect(damp(0, 1, 3, 0.016)).toBeCloseTo(0.046866212922495265, 12);
    expect(damp(0.3, 1, 3, 0)).toBe(0.3);
  });

  it('eases between its edges and is flat outside', () => {
    expect([smoothstep(0, 0.15, 1), smoothstep(2, 0.15, 1)]).toEqual([0, 1]);
    expect(smoothstep(0.5, 0.15, 1)).toBeCloseTo(0.369020964787299, 12);
  });
});

// Reference values computed with three.js r187 (PerspectiveCamera and nested Object3D), which drew the orb before.
describe('matrices', () => {
  it('projects like a 40 degree perspective camera', () => {
    expectClose(perspective((40 * Math.PI) / 180, 1008 / 901, 0.1, 30), [
      2.4558305108418796, 0, 0, 0, 0, 2.7474774194546225, 0, 0,
      0, 0, -1.0066889632107023, -1, 0, 0, -0.20066889632107024, 0,
    ]);
  });

  it('translates, scales and rotates in XYZ order', () => {
    expectClose(transform([0.54, 0.14, -5.2], 0.8, [1.05, 0.3, -0.35]), [
      0.7179336235776089, 0.056147043670861874, -0.34845203633175476, 0,
      0.26206623000268714, 0.4442427704955343, 0.611530581373189, 0,
      0.23641616532907161, -0.6629448471399972, 0.38027822238674497, 0,
      0.54, 0.14, -5.2, 1,
    ]);
  });
});
