// WebGL2 drawing of the orb: a glow quad, the displaced sphere and the halo points, in that order.
import { buildHalo, buildIcosphere } from './geometry';
import { projection } from './motion';
import { glowFragment, glowVertex, orbFragment, orbVertex, particleFragment, particleVertex } from './shaders';

const ORB_RADIUS = 1.2;

// The shaders are written in GLSL ES 1.00 style; these lines make them valid GLSL ES 3.00.
// Every transform here is a rotation with an even scale, so the model-view matrix also transforms normals.
const VERTEX_HEADER = `#version 300 es
#define attribute in
#define varying out
#define normalMatrix mat3(modelViewMatrix)
precision highp float;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
attribute vec3 position;
attribute vec2 uv;
`;
const FRAGMENT_HEADER = `#version 300 es
#define varying in
#define gl_FragColor fragColor
precision highp float;
out highp vec4 fragColor;
`;

function createProgram(gl, vertex, fragment) {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX_HEADER + vertex],
    [gl.FRAGMENT_SHADER, FRAGMENT_HEADER + fragment],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  return program;
}

/** A vertex array for `attributes` ({ name: [data, components] }) and an optional index. */
function createVertexArray(gl, program, attributes, index) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  for (const [name, [data, components]] of Object.entries(attributes)) {
    const location = gl.getAttribLocation(program, name);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, components, gl.FLOAT, false, 0, 0);
  }
  if (index) {
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
  }
  return vao;
}

/**
 * Compiles in the background where the browser can: call `prepare()` once per frame until it returns true,
 * then `resize()` and `draw()`. `prepare()` throws when a shader does not compile or link.
 */
export function createRenderer(gl, profile) {
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  const programs = {
    glow: createProgram(gl, glowVertex, glowFragment),
    orb: createProgram(gl, orbVertex, orbFragment),
    halo: createProgram(gl, particleVertex, particleFragment),
  };
  let parts = null;

  function part(name, attributes, index) {
    const program = programs[name];
    const locations = {};
    return {
      program,
      vao: createVertexArray(gl, program, attributes, index),
      // WebGL ignores a write to a uniform the shader does not have (location null).
      uniform: (id) => (locations[id] ??= gl.getUniformLocation(program, id)),
    };
  }

  function prepare() {
    if (parts) return true;
    const all = Object.values(programs);
    if (parallel && !all.every((p) => gl.getProgramParameter(p, parallel.COMPLETION_STATUS_KHR))) return false;
    if (!all.every((p) => gl.getProgramParameter(p, gl.LINK_STATUS))) throw new Error('Orb shaders did not link');

    const sphere = buildIcosphere(ORB_RADIUS, profile.detail);
    const halo = Object.entries(buildHalo(profile.particles)).map(([name, data]) => [name, [data, 1]]);
    const quad = new Float32Array([-3.5, -3.5, 0, 3.5, -3.5, 0, -3.5, 3.5, 0, 3.5, 3.5, 0]);
    parts = {
      glow: part('glow', { position: [quad, 3], uv: [new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), 2] }),
      orb: part('orb', { position: [sphere.position, 3] }, sphere.index),
      halo: part('halo', Object.fromEntries(halo)),
      sphereIndices: sphere.index.length,
    };
    gl.useProgram(programs.orb);
    gl.uniform1f(parts.orb.uniform('uRadius'), ORB_RADIUS);
    gl.uniform1f(parts.orb.uniform('uDistort'), 1);
    gl.useProgram(programs.halo);
    gl.uniform1f(parts.halo.uniform('uSize'), profile.pointSize);

    gl.enable(gl.BLEND);
    gl.enable(gl.CULL_FACE); // the far side of the sphere is not drawn
    return true;
  }

  /** `width` and `height` in CSS pixels. */
  function resize(width, height, dpr) {
    gl.canvas.width = Math.floor(width * dpr);
    gl.canvas.height = Math.floor(height * dpr);
    gl.viewport(0, 0, Math.round(width * dpr), Math.round(height * dpr));
    const matrix = projection(width / height);
    for (const { program, uniform } of [parts.glow, parts.orb, parts.halo]) {
      gl.useProgram(program);
      gl.uniformMatrix4fv(uniform('projectionMatrix'), false, matrix);
      gl.uniform1f(uniform('uPx'), dpr);
    }
  }

  function begin({ program, vao, uniform }, matrix, motion, opacity, additive) {
    gl.useProgram(program);
    gl.bindVertexArray(vao);
    gl.uniformMatrix4fv(uniform('modelViewMatrix'), false, matrix);
    gl.uniform1f(uniform('uTime'), motion.t);
    gl.uniform1f(uniform('uTheme'), motion.theme);
    gl.uniform1f(uniform('uOpacity'), opacity);
    // The shaders write straight alpha; the canvas is composited as premultiplied.
    gl.blendFuncSeparate(gl.SRC_ALPHA, additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA, gl.ONE, additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
  }

  function draw(motion, placement) {
    const additive = motion.theme > 0.5; // light adds up on a dark page, but would vanish on a light one
    const { opacity } = placement;
    gl.clear(gl.COLOR_BUFFER_BIT);

    begin(parts.glow, placement.glow, motion, opacity, additive);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    begin(parts.orb, placement.orb, motion, opacity, false);
    gl.uniform2f(parts.orb.uniform('uPointer'), motion.px, motion.py);
    gl.drawElements(gl.TRIANGLES, parts.sphereIndices, gl.UNSIGNED_SHORT, 0);

    begin(parts.halo, placement.halo, motion, opacity, additive);
    gl.drawArrays(gl.POINTS, 0, profile.particles);
  }

  return { prepare, resize, draw };
}
