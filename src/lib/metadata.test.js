import { describe, expect, it } from 'vitest';
import siteMetadata from '@/utils/metaData';
import { createPageMetadata, createWebSiteJsonLd, DEFAULT_SOCIAL_IMAGE } from './metadata';

describe('site metadata', () => {
    it('does not advertise a site search the site does not have', () => {
        const ld = createWebSiteJsonLd();
        expect(ld).not.toHaveProperty('potentialAction');
        expect(JSON.stringify(ld)).not.toContain('SearchAction');
        expect(ld['@type']).toBe('WebSite');
    });

    it('points the social banner at the generated default image, not a missing file', () => {
        expect(siteMetadata.socialBanner).toBe('/opengraph-image');
        expect(DEFAULT_SOCIAL_IMAGE).toBe(siteMetadata.socialBanner);
    });

    it('gives a page without its own image the default og and twitter image', () => {
        const m = createPageMetadata({ title: 'T', description: 'D', url: 'https://x.test/a' });
        expect(m.openGraph.images).toEqual([DEFAULT_SOCIAL_IMAGE]);
        expect(m.twitter.images).toEqual([DEFAULT_SOCIAL_IMAGE]);
    });

    it('lets a page image win over the default', () => {
        const images = [{ url: 'https://x.test/own.png' }];
        const m = createPageMetadata({ title: 'T', description: 'D', url: 'u', ogImages: images });
        expect(m.openGraph.images).toBe(images);
        expect(m.twitter.images).toBe(images);
    });
});
