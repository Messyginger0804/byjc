import React, { StrictMode } from 'react';
// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HeroScene from './HeroScene';

const profile = { detail: 2, particles: 10, dpr: [1, 1.75], antialias: true, pointSize: 5 };
const FRAME = 16;

/** A WebGL2 context that accepts everything and records the calls. */
function stubGl(canvas, { linked = true, compiling = () => false } = {}) {
  const calls = {};
  const answers = {
    getExtension: (name) => (name === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: 'done' } : { loseContext: () => { calls.loseContext = 1; } }),
    getProgramParameter: (_program, what) => (what === 'done' ? !compiling() : linked),
    getUniformLocation: (_program, name) => name,
  };
  const gl = new Proxy({ canvas, calls }, {
    get(target, key) {
      if (key in target) return target[key];
      if (key === key.toUpperCase()) return key;
      return (...args) => {
        (calls[key] ??= []).push(args);
        return key in answers ? answers[key](...args) : {};
      };
    },
  });
  return gl;
}

let contexts;
let options;
let observers;
let box;
const frames = () => contexts.at(-1).calls.clear?.length ?? 0;
const pass = (ms) => act(() => { vi.advanceTimersByTime(ms); });
const count = (ms) => {
  const before = frames();
  pass(ms);
  return frames() - before;
};
const setup = (Wrapper = React.Fragment) => {
  const props = { onReady: vi.fn(), onFail: vi.fn() };
  const view = render(<Wrapper><HeroScene profile={profile} {...props} /></Wrapper>);
  return { ...view, ...props, canvas: () => view.container.querySelector('canvas') };
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  contexts = [];
  options = {};
  observers = {};
  box = { width: 400, height: 300 };
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => box);
  HTMLCanvasElement.prototype.getContext = function getContext(type, attributes) {
    if (type !== 'webgl2' || options.missing) return null;
    contexts.push(stubGl(this, options));
    contexts.at(-1).attributes = attributes;
    return contexts.at(-1);
  };
  for (const name of ['ResizeObserver', 'IntersectionObserver']) {
    vi.stubGlobal(name, class {
      constructor(callback) { observers[name] = callback; }
      observe() {}
      disconnect() { delete observers[name]; }
    });
  }
  document.documentElement.className = 'dark';
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('HeroScene', () => {
  it('reports ready once, with the second frame', () => {
    const { onReady, onFail } = setup();
    pass(FRAME);
    expect(onReady).not.toHaveBeenCalled();
    pass(500);
    expect(onReady).toHaveBeenCalledTimes(1);
    expect(onFail).not.toHaveBeenCalled();
  });

  it('draws glow, orb and halo, additively only on a dark page', () => {
    setup();
    pass(FRAME);
    const { calls } = contexts[0];
    expect(calls.drawArrays).toEqual([['TRIANGLE_STRIP', 0, 4], ['POINTS', 0, 10]]);
    expect(calls.drawElements).toEqual([['TRIANGLES', 20 * 9 * 3, 'UNSIGNED_SHORT', 0]]);
    const blending = () => calls.blendFuncSeparate.slice(-3).map((args) => args[1]);
    expect(blending()).toEqual(['ONE', 'ONE_MINUS_SRC_ALPHA', 'ONE']);
    document.documentElement.className = '';
    return Promise.resolve().then(() => { // mutation observers run as microtasks
      pass(1000);
      expect(blending()).toEqual(['ONE_MINUS_SRC_ALPHA', 'ONE_MINUS_SRC_ALPHA', 'ONE_MINUS_SRC_ALPHA']);
    });
  });

  it('waits for shaders that are still compiling', () => {
    let compiling = true;
    options = { compiling: () => compiling };
    const { onReady } = setup();
    expect(count(500)).toBe(0);
    compiling = false;
    pass(100);
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['WebGL2 is missing', { missing: true }],
    ['a shader does not link', { linked: false }],
  ])('fails once and leaves no canvas when %s', (_name, given) => {
    options = given;
    const { onReady, onFail, canvas } = setup();
    pass(500);
    expect(onFail).toHaveBeenCalledTimes(1);
    expect(onReady).not.toHaveBeenCalled();
    expect(canvas()).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('fails when the context is lost, before or after the first frame', () => {
    for (const ms of [0, 500]) {
      const { onReady, onFail, canvas, unmount } = setup();
      if (ms) pass(ms);
      act(() => { canvas().dispatchEvent(new Event('webglcontextlost')); });
      expect(onFail).toHaveBeenCalledTimes(1);
      expect(count(500)).toBe(0);
      expect(onReady).toHaveBeenCalledTimes(ms ? 1 : 0);
      unmount();
    }
  });

  it('draws 30 frames a second after two seconds without input and every frame again with it', () => {
    setup();
    expect(count(1600)).toBe(100);
    pass(1000);
    const idle = count(4000) / 4;
    expect(idle).toBeGreaterThanOrEqual(29);
    expect(idle).toBeLessThanOrEqual(31);
    for (const type of ['pointermove', 'scroll']) {
      window.dispatchEvent(new MouseEvent(type, { clientX: 5, clientY: 5 }));
      expect(count(160)).toBeGreaterThanOrEqual(9);
      pass(2500);
      expect(count(1000)).toBeLessThanOrEqual(31);
    }
  });

  it('stops offscreen and in a hidden tab, and paused time does not count', () => {
    setup();
    pass(160);
    const time = () => contexts[0].calls.uniform1f.filter(([name]) => name === 'uTime').at(-1)[1];
    const before = time();
    act(() => observers.IntersectionObserver([{ isIntersecting: false }]));
    window.dispatchEvent(new Event('scroll'));
    expect(count(5000)).toBe(0);
    act(() => observers.IntersectionObserver([{ isIntersecting: true }]));
    expect(count(FRAME * 2)).toBeGreaterThan(0);
    expect(time() - before).toBeLessThan(0.05);

    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(count(5000)).toBe(0);
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(count(160)).toBeGreaterThan(5);
  });

  it('follows the size of its box and the pixel ratio, within the profile', () => {
    vi.stubGlobal('devicePixelRatio', 3);
    box = { width: 0, height: 0 };
    const { canvas } = setup();
    expect(count(500)).toBe(0);
    box = { width: 400.5, height: 300 };
    act(() => observers.ResizeObserver());
    expect(count(160)).toBeGreaterThan(5);
    expect([canvas().width, canvas().height]).toEqual([700, 525]);
    vi.stubGlobal('devicePixelRatio', 1);
    pass(100);
    expect([canvas().width, canvas().height]).toEqual([400, 300]);
  });

  it('releases everything on unmount', () => {
    const removed = vi.spyOn(window, 'cancelAnimationFrame');
    const { unmount, onFail } = setup();
    pass(100);
    unmount();
    expect(removed).toHaveBeenCalled();
    expect(contexts[0].calls.loseContext).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
    expect(observers).toEqual({});
    window.dispatchEvent(new Event('scroll'));
    expect(count(500)).toBe(0);
    expect(onFail).not.toHaveBeenCalled();
  });

  // React runs effects twice in development; the second run must not get the context the first one gave up.
  it('starts on a new canvas when effects run twice', () => {
    const { onReady, container } = setup(StrictMode);
    expect(contexts).toHaveLength(2);
    expect(contexts[0].canvas).not.toBe(contexts[1].canvas);
    expect(container.querySelectorAll('canvas')).toHaveLength(1);
    pass(100);
    expect(onReady).toHaveBeenCalledTimes(1);
  });
});
