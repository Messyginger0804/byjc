import { describe, expect, it } from 'vitest';
import { ALLOWED_IMAGE_HOSTS, isAllowedImageUrl } from './imageHosts.js';

describe('isAllowedImageUrl', () => {
    it('lists the host next.config.js allows', () => {
        expect(ALLOWED_IMAGE_HOSTS).toContain('framerusercontent.com');
    });

    it('accepts empty values, relative paths and allowed hosts', () => {
        for (const ok of [undefined, null, '', '/blog-images/a.jpg', 'https://framerusercontent.com/x.png']) {
            expect(isAllowedImageUrl(ok)).toBe(true);
        }
    });

    it('rejects other hosts, protocol-relative URLs, other schemes and unparsable URLs', () => {
        for (const bad of ['https://example.org/a.png', '//example.org/a.png', 'http://a.framerusercontent.com.evil.io/x', 'javascript:alert(1)', 'data:image/png;base64,AA', 'https://']) {
            expect(isAllowedImageUrl(bad)).toBe(false);
        }
    });
});
