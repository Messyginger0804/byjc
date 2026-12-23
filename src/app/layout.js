import { cssFunc } from '@/utils';
import './globals.css'
import localFont from 'next/font/local'
import siteMetadata from '@/utils/metaData';
import Header from '@/components/Header/Header';
import Footer from '@/components/Footer/Index';
import { bannerStuff } from '@/data/utilities';
import InsightBanner from '@/components/Portfolio/InsightBanner';
import FloatingContactButton from '@/components/Contact/FloatingContactButton';
import MotionProvider from '@/components/Motion/MotionProvider';

// Self-hosted variable fonts (latin subset); see src/app/fonts/README.md.
const manrope = localFont({
  src: './fonts/manrope-latin-wght-normal.woff2',
  weight: '400 800',
  style: 'normal',
  display: "swap",
  variable: "--font-mr",
});

const spaceGrotesk = localFont({
  src: './fonts/space-grotesk-latin-wght-normal.woff2',
  weight: '500 700',
  style: 'normal',
  display: "swap",
  variable: "--font-sg",
});

const jetbrainsMono = localFont({
  src: './fonts/jetbrains-mono-latin-wght-normal.woff2',
  weight: '400 500',
  style: 'normal',
  display: "swap",
  preload: false,
  variable: "--font-jb",
});

export const metadata = {
  metadataBase: new URL(siteMetadata.siteUrl),
  title: {
    template: `%s | ${siteMetadata.title}`,
    default: siteMetadata.title, // a default is required when creating a template
  },
  description: siteMetadata.description,
  openGraph: {
    title: siteMetadata.title,
    description: siteMetadata.description,
    url: siteMetadata.siteUrl,
    siteName: siteMetadata.title,
    images: [siteMetadata.socialBanner],
    locale: "en_US",
    type: "website",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      noimageindex: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  twitter: {
    card: "summary_large_image",
    title: siteMetadata.title,
    images: [siteMetadata.socialBanner],
  },
  alternates: {
    types: {
      'application/rss+xml': `${siteMetadata.siteUrl}/feed.xml`,
    },
  },
};

// Runs while the browser reads the head, before the first paint: the theme, and the class that lets sections wait for
// their entrance (globals.css, "Entrances"). If the page's code has not started after 4 s, everything is shown.
const HEAD_SCRIPT = `(function (root) {
  if ('IntersectionObserver' in window) {
    root.classList.add('motion');
    window.__motionTimer = setTimeout(function () { root.classList.remove('motion') }, 4000);
  }
  var stored = localStorage.getItem('theme');
  root.classList.toggle('dark', stored === 'dark' || (stored === null && matchMedia('(prefers-color-scheme: dark)').matches));
})(document.documentElement)`.replace(/\n\s*/g, ' ');

export default function RootLayout({ children }) {
  return (
    <html
      lang="en"
      className={cssFunc("scroll-smooth", manrope.variable, spaceGrotesk.variable, jetbrainsMono.variable)}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: HEAD_SCRIPT }} />
      </head>
      <body className="font-mr min-h-screen bg-paper text-dark dark:bg-ink dark:text-[#e8e9ee]">
        <div className="atmosphere" aria-hidden="true">
          <div className="atmosphere-blob a" />
          <div className="atmosphere-blob b" />
          <div className="atmosphere-blob c" />
          <div className="atmosphere-grain" />
        </div>
        <a href="#main" className="skip-link">Skip to content</a>
        <MotionProvider>
          <Header/>
          <InsightBanner insights={bannerStuff} />
          <main id="main" tabIndex={-1} className="outline-none focus-visible:ring-2 focus-visible:ring-accent dark:focus-visible:ring-accent-bright focus-visible:ring-offset-4 focus-visible:ring-offset-paper dark:focus-visible:ring-offset-ink">
            {children}
          </main>
          <FloatingContactButton />
          <Footer/>
        </MotionProvider>
      </body>
    </html>
  );
}
