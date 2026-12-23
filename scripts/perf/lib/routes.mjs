// The measured routes. `key` is the stable name used in result files; `path` is what is requested.
import { CATEGORY_SLUG, LONG_POST_SLUG, SHORT_POST_SLUG } from './dataset.mjs';

export const ROUTES = [
  { key: '/' , path: '/', prerendered: 'index' },
  { key: '/blogs', path: '/blogs' },
  { key: '/blogs/[slug] long', path: `/blogs/${LONG_POST_SLUG}`, rerender: true },
  { key: '/blogs/[slug] short', path: `/blogs/${SHORT_POST_SLUG}` },
  { key: '/categories/all', path: '/categories/all' },
  { key: '/categories/[slug]', path: `/categories/${CATEGORY_SLUG}` },
  { key: '/about', path: '/about' },
  { key: '/portfolio', path: '/portfolio' },
  { key: '/jokes', path: '/jokes', prerendered: 'jokes' },
  { key: '/contact', path: '/contact' },
  { key: '/resume', path: '/resume' },
  { key: '/privacy-policy', path: '/privacy-policy' },
  { key: '/admin/login', path: '/admin/login' },
  { key: '404', path: '/perf-no-such-page', expectStatus: 404 },
  { key: '/feed.xml', path: '/feed.xml' },
  { key: '/sitemap.xml', path: '/sitemap.xml' },
  { key: '/robots.txt', path: '/robots.txt' },
  { key: '/opengraph-image', path: '/opengraph-image' },
  { key: '/manifest.webmanifest', path: '/manifest.webmanifest' },
  { key: '/api/blogs', path: '/api/blogs' },
  { key: '/api/blogs/[slug]', path: `/api/blogs/${LONG_POST_SLUG}` },
  { key: '/api/comments/[blogSlug]', path: `/api/comments/${LONG_POST_SLUG}` },
  { key: '/api/jokes/random', path: '/api/jokes/random' },
  // The route only exports PATCH, so a GET is answered 405 without reaching the database.
  { key: '/api/jokes/top10', path: '/api/jokes/top10', expectStatus: 405 },
  { key: '/api/blog-of-the-month', path: '/api/blog-of-the-month' },
  { key: '/api/health/live', path: '/api/health/live' },
  { key: '/api/health/readiness', path: '/api/health/readiness' },
];

export const BROWSER_PAGES = [
  { key: '/', path: '/' },
  { key: '/blogs', path: '/blogs' },
  { key: '/blogs/[slug] long', path: `/blogs/${LONG_POST_SLUG}` },
  { key: '/about', path: '/about' },
  { key: '/portfolio', path: '/portfolio' },
  { key: '/jokes', path: '/jokes' },
  { key: '/contact', path: '/contact' },
];

/** Client-side navigations timed from the click to the new page's heading: a link in `area` of page `from`. */
export const CLICKS = [
  { key: 'header /about -> /blogs', from: '/about', area: 'header', to: '/blogs' },
  { key: 'header /blogs -> /about', from: '/blogs', area: 'header', to: '/about' },
  { key: 'header /about -> /', from: '/about', area: 'header', to: '/' },
  { key: 'header /about -> /portfolio', from: '/about', area: 'header', to: '/portfolio' },
  { key: 'post card /blogs -> post', from: '/blogs', area: 'main', toPrefix: '/blogs/perf-' },
];
