// Vercel can regenerate a statically rendered home page for the path `/index`, so `usePathname()` returns
// `/index` in the server HTML while the browser's path is `/`. Layout components read the path through this.
export function normalizePathname(pathname) {
  return pathname === '/index' ? '/' : pathname;
}
