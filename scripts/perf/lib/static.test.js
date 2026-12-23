import { describe, expect, it } from 'vitest';
import { parseRouteTable } from './static.mjs';

describe('parseRouteTable', () => {
  it('reads render modes and revalidate times from the build output', () => {
    const output = [
      'Route (app)                   Revalidate  Expire',
      '┌ ○ /                                 5m      1y',
      '├ ƒ /api/blogs/[slug]',
      '└ ● /blogs/[slug]',
      '',
      'ƒ Proxy (Middleware)',
    ].join('\n');
    expect(parseRouteTable(output)).toEqual([
      { route: '/', mode: 'static', revalidate: '5m', expire: '1y' },
      { route: '/api/blogs/[slug]', mode: 'dynamic', revalidate: null, expire: null },
      { route: '/blogs/[slug]', mode: 'ssg', revalidate: null, expire: null },
    ]);
  });
});
