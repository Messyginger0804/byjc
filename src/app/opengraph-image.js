import { ImageResponse } from 'next/og';
import siteMetadata from '@/utils/metaData';

export const alt = siteMetadata.title;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

// Default social card for every page without its own image. Drawn from text and
// shapes only, so it needs no asset file and no network fetch.
export default function Image() {
    return new ImageResponse(
        (
            <div
                style={{
                    width: '100%',
                    height: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'center',
                    padding: 96,
                    background: 'linear-gradient(135deg, #0f1220 0%, #3568bd 100%)',
                    color: '#ffffff',
                }}
            >
                <div style={{ fontSize: 120, fontWeight: 700, lineHeight: 1.1 }}>{siteMetadata.title}</div>
                <div style={{ fontSize: 44, marginTop: 24, opacity: 0.85 }}>{siteMetadata.headerTitle}</div>
                <div style={{ fontSize: 32, marginTop: 48, opacity: 0.7 }}>byjc.dev</div>
            </div>
        ),
        size,
    );
}
