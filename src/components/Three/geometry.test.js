import { describe, expect, it } from 'vitest';
import { buildHalo, buildIcosphere } from './geometry';

const vertex = ({ position }, i) => [...position.subarray(i * 3, i * 3 + 3)];
const triangle = (sphere, n) => [...sphere.index.subarray(n * 3, n * 3 + 3)].flatMap((i) => vertex(sphere, i));

describe('buildIcosphere', () => {
  it.each([14, 24, 26, 48])('has 20 * (detail + 1)^2 triangles and fits 16-bit indices: detail %i', (detail) => {
    const { position, index } = buildIcosphere(1.2, detail);
    const vertices = position.length / 3;
    expect(index).toHaveLength(20 * (detail + 1) ** 2 * 3);
    expect(vertices).toBe(10 * (detail + 2) * (detail + 3));
    expect(vertices).toBeLessThan(65536);
    expect(Math.max(...new Set(index))).toBe(vertices - 1);
  });

  it('puts every vertex on the sphere and faces every triangle outwards', () => {
    const sphere = buildIcosphere(1.2, 5);
    for (let i = 0; i < sphere.position.length / 3; i++) expect(Math.hypot(...vertex(sphere, i))).toBeCloseTo(1.2, 5);
    let area = 0;
    for (let n = 0; n < sphere.index.length / 3; n++) {
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = triangle(sphere, n);
      const [ux, uy, uz, vx, vy, vz] = [bx - ax, by - ay, bz - az, cx - ax, cy - ay, cz - az];
      const normal = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      expect(normal[0] * ax + normal[1] * ay + normal[2] * az).toBeGreaterThan(0);
      area += Math.hypot(...normal) / 2;
    }
    // Without gaps or overlaps the surface comes close to the sphere's.
    expect(area / (4 * Math.PI * 1.2 ** 2)).toBeGreaterThan(0.98);
    expect(area / (4 * Math.PI * 1.2 ** 2)).toBeLessThan(1);
  });

  // Blending without a depth buffer shows the order of the triangles. Values from three.js r187's IcosahedronGeometry(1.2, 2).
  it('keeps the triangle order of the original geometry', () => {
    const sphere = buildIcosphere(1.2, 2);
    const first = [-0.876030683517456, 0.7835456728935242, 0.24212892353534698, -0.48425784707069397, 1.02567458152771, 0.3917728364467621, -0.6308773159980774, 1.0207809209823608, 0];
    const hundredth = [0.48425784707069397, -1.02567458152771, 0.3917728364467621, 0, -1.1210068464279175, 0.4281865060329437, 0.24212892353534698, -1.1753184795379639, 0];
    triangle(sphere, 0).forEach((v, i) => expect(v).toBeCloseTo(first[i], 6));
    triangle(sphere, 100).forEach((v, i) => expect(v).toBeCloseTo(hundredth[i], 6));
  });
});

describe('buildHalo', () => {
  it('is the same on every call and stays outside the orb', () => {
    const halo = buildHalo(700);
    expect(halo).toEqual(buildHalo(700));
    expect(Object.values(halo).every((values) => values.length === 700)).toBe(true);
    expect(Math.min(...halo.aRadius)).toBeGreaterThanOrEqual(1.85);
    expect(Math.max(...halo.aRadius)).toBeLessThanOrEqual(3.85);
    expect(Math.min(...halo.aSpeed)).toBeGreaterThan(0);
  });
});
