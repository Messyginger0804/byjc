import { describe, expect, it } from 'vitest';
import { normalizePathname } from './routePath';

describe('normalizePathname', () => {
  it('maps /index to the home path', () => {
    expect(normalizePathname('/index')).toBe('/');
  });

  it('leaves every other value untouched', () => {
    for (const value of ['/', '/about', '/blogs/index', '/index/more', '/indexes', '', null, undefined]) {
      expect(normalizePathname(value)).toBe(value);
    }
  });
});
