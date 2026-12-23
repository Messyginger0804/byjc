import bundleAnalyzer from '@next/bundle-analyzer';
import { contentSecurityPolicy } from './src/lib/contentSecurity.js';
import { ALLOWED_IMAGE_HOSTS } from './src/lib/imageHosts.js';

const withBundleAnalyzer = bundleAnalyzer({
  enabled: process.env.ANALYZE === 'true',
});

const nextConfig = withBundleAnalyzer({
  output: 'standalone',
  // The resume route reads its file at build time only.
  outputFileTracingExcludes: { '/api/resume/download': ['./public/**'] },
  poweredByHeader: false,
  reactStrictMode: true,
  compiler: {
    removeConsole: { exclude: ['error', 'warn'] },
  },
  images: {
    formats: ['image/avif', 'image/webp'],
    // One day: without a CDN the browser is told the same, so a file replaced under its old name stays visible that long.
    minimumCacheTTL: 86400,
    // Without the default 2048 and 3840: the widest image on the site takes 1280 px.
    deviceSizes: [640, 750, 828, 1080, 1200, 1920],
    qualities: [75],
    remotePatterns: ALLOWED_IMAGE_HOSTS.map((hostname) => ({
      protocol: 'https',
      hostname,
      pathname: '/**',
    })),
  },
  // The other subdomains are handled in src/proxy.js: a redirect here would run before its admin check.
  async redirects() {
    const has = [{ type: "host", value: "resume.byjc.dev" }];
    return [
      { source: "/", has, destination: "https://www.byjc.dev/resume", permanent: false },
      { source: "/:path+", has, destination: "https://www.byjc.dev/resume/:path+", permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
      {
        source: "/resume",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }]
      },
      // Header rules match the requested path, not the rewritten one, so both paths of the file need them.
      ...["/assets/resume.pdf", "/api/resume/download"].map((source) => ({
        source,
        headers: [
          { key: "Cache-Control", value: "public, max-age=3600" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      })),
      {
        source: "/api/resume/download",
        headers: [
          { key: "Content-Type", value: "application/pdf" },
          { key: "Content-Disposition", value: 'attachment; filename="resume.pdf"' },
        ],
      },
      // Not immutable: these files keep their name when they are replaced.
      ...["/blog-images/:path+", "/about-images/:path+", "/assets/:folder(home|mes|brands|recommendations)/:path+"].map((source) => ({
        source,
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      })),
    ];
  },
});

export default nextConfig;
