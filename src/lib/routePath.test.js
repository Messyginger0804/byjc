import { describe, expect, it } from 'vitest';
import { isRouteRoot, normalizePathname } from './routePath';

describe('normalizePathname', () => {
  it('maps /index to the home path', () => {
    expect(normalizePathname('/index')).toBe('/');
  });

  it('maps /blogs/index to the blog list', () => {
    expect(normalizePathname('/blogs/index')).toBe('/blogs');
  });

  it('leaves every other value untouched', () => {
    for (const value of ['/', '/about', '/blogs/index/more', '/blogs/index-cards', '/index/more', '/indexes', '', null, undefined]) {
      expect(normalizePathname(value)).toBe(value);
    }
  });
});

describe('isRouteRoot', () => {
  it('accepts the route itself, also under the name Vercel may regenerate it with', () => {
    for (const segments of [undefined, [], ['index']]) expect(isRouteRoot(segments)).toBe(true);
  });

  it('rejects every path below the route', () => {
    for (const segments of [['x'], ['index', 'x'], ['x', 'index'], ['index', 'index']]) expect(isRouteRoot(segments)).toBe(false);
  });
});
