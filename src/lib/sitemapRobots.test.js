import { describe, expect, it } from 'vitest';
import robots from '@/app/robots.js';
import siteMetadata from '@/utils/metaData';

describe('robots route', () => {
    it('allows /, disallows /admin/ and /api/, and names the sitemap', () => {
        const result = robots();
        expect(result.rules).toMatchObject({
            userAgent: '*',
            allow: '/',
            disallow: ['/admin/', '/api/'],
        });
        expect(result.sitemap).toBe(`${siteMetadata.siteUrl}/sitemap.xml`);
    });
});
