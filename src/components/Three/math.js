// The few maths helpers the orb needs. Matrices are column-major, as WebGL takes them.

export const clamp = (x, min, max) => Math.min(max, Math.max(min, x));

/** Move `x` towards `target`; the result after a given time does not depend on the frame rate. */
export const damp = (x, target, lambda, dt) => x + (target - x) * (1 - Math.exp(-lambda * dt));

export function smoothstep(x, min, max) {
  const t = clamp((x - min) / (max - min), 0, 1);
  return t * t * (3 - 2 * t);
}

/** `fov` is the vertical field of view in radians. */
export function perspective(fov, aspect, near, far) {
  const f = 1 / Math.tan(fov / 2);
  const depth = far - near;
  return [
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, -(far + near) / depth, -1,
    0, 0, (-2 * far * near) / depth, 0,
  ];
}

/** Translate, then scale evenly, then rotate by Rx * Ry * Rz. */
export function transform([x, y, z], scale, [rx, ry, rz]) {
  const a = Math.cos(rx);
  const b = Math.sin(rx);
  const c = Math.cos(ry);
  const d = Math.sin(ry);
  const e = Math.cos(rz);
  const f = Math.sin(rz);
  return [
    scale * c * e, scale * (a * f + b * e * d), scale * (b * f - a * e * d), 0,
    scale * -c * f, scale * (a * e - b * f * d), scale * (b * e + a * f * d), 0,
    scale * d, scale * -b * c, scale * a * c, 0,
    x, y, z, 1,
  ];
}
