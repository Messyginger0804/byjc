// Vercel can regenerate a statically rendered page for the path `/index` (home) or `/blogs/index` (the blog list), so
// `usePathname()` returns that in the server HTML while the browser's path is `/` or `/blogs`. Layout components read
// the path through this.
export function normalizePathname(pathname) {
  if (pathname === '/index') return '/';
  return pathname === '/blogs/index' ? '/blogs' : pathname;
}

/**
 * True when an optional catch-all segment (`[[...index]]`) stands for the route itself and not for a path below it.
 * The literal `index` is the same page, for the reason above.
 */
export function isRouteRoot(segments) {
  return !segments?.length || (segments.length === 1 && segments[0] === 'index');
}
