// The one list of remote image hosts. next.config.js builds images.remotePatterns
// from it, and the blog API, the image components and the markdown renderer check
// against it, because next/image throws for any other host.
export const ALLOWED_IMAGE_HOSTS = ['framerusercontent.com'];

// Empty values and site-relative paths are allowed; an absolute or
// protocol-relative URL must be http(s) on an allowed host.
export function isAllowedImageUrl(value) {
    if (typeof value !== 'string') return true;
    const src = value.trim();
    if (!src) return true;
    if (src.startsWith('/') && !src.startsWith('//')) return true;
    if (/^[a-z][a-z\d+.-]*:/i.test(src) && !/^https?:/i.test(src)) return false;
    try {
        const url = new URL(src.startsWith('//') ? `https:${src}` : src);
        return ALLOWED_IMAGE_HOSTS.includes(url.hostname);
    } catch {
        return false;
    }
}
