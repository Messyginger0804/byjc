// Geometry of the orb and its halo, as typed arrays ready for upload.

const T = (1 + Math.sqrt(5)) / 2;
const CORNERS = [
  [-1, T, 0], [1, T, 0], [-1, -T, 0], [1, -T, 0],
  [0, -1, T], [0, 1, T], [0, -1, -T], [0, 1, -T],
  [T, 0, -1], [T, 0, 1], [-T, 0, -1], [-T, 0, 1],
];
const FACES = [
  [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
  [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
  [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
  [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
];

const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/**
 * An icosahedron with every edge cut into `detail + 1` parts, pushed out to a sphere. Triangles are
 * counter-clockwise from outside. Their order matters: the surface is blended without a depth buffer.
 * Vertices are shared within a face, so the costly vertex shader runs about a sixth as often as without an index.
 */
export function buildIcosphere(radius, detail) {
  const cols = detail + 1;
  const position = new Float32Array(FACES.length * ((cols + 1) * (cols + 2)) / 2 * 3);
  const index = new Uint16Array(FACES.length * cols * cols * 3);
  let vertices = 0;
  let written = 0;

  for (const face of FACES) {
    const [a, b, c] = face.map((corner) => CORNERS[corner]);
    const rowStart = [];
    for (let i = 0; i <= cols; i++) {
      rowStart.push(vertices);
      const left = lerp(a, c, i / cols);
      const right = lerp(b, c, i / cols);
      const rows = cols - i;
      for (let j = 0; j <= rows; j++) {
        const p = rows ? lerp(left, right, j / rows) : left;
        const scale = radius / Math.hypot(...p);
        position.set(p.map((v) => v * scale), vertices * 3);
        vertices += 1;
      }
    }
    for (let i = 0; i < cols; i++) {
      for (let k = 0; k < cols - i; k++) {
        const here = rowStart[i] + k;
        const above = rowStart[i + 1] + k;
        index.set([here + 1, above, here], written);
        written += 3;
        if (k < cols - i - 1) {
          index.set([here + 1, above + 1, above], written);
          written += 3;
        }
      }
    }
  }
  return { position, index };
}

// Small deterministic PRNG so the halo is the same on every visit.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One value per particle and attribute; the vertex shader turns them into an orbit. */
export function buildHalo(count) {
  const rand = mulberry32(1187);
  const aRadius = new Float32Array(count);
  const aAngle = new Float32Array(count);
  const aHeight = new Float32Array(count);
  const aSpeed = new Float32Array(count);
  const aSeed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const r = 1.85 + Math.pow(rand(), 1.5) * 2.0;
    aRadius[i] = r;
    aAngle[i] = rand() * Math.PI * 2;
    aHeight[i] = (rand() + rand() - 1) * 0.3 * (r - 1.4);
    aSpeed[i] = (0.32 / Math.pow(r, 1.2)) * (0.7 + rand() * 0.6);
    aSeed[i] = rand();
  }
  return { aRadius, aAngle, aHeight, aSpeed, aSeed };
}
