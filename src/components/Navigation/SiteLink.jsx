'use client';

import { useState } from 'react';
import Link from 'next/link';

// The data of these two pages is large, and the header and footer link to them on every page.
const isHeavy = (href) => /^(https?:\/\/[^/]+)?\/(portfolio)?$/.test(href);

/**
 * Link of the header, menu and footer. Light pages are prefetched when the link is on screen, as with `next/link`;
 * the home page and the portfolio only once the visitor points at, touches or focuses the link.
 */
export default function SiteLink({ children, ...props }) {
  const [intent, setIntent] = useState(false);
  if (!isHeavy(props.href)) return <Link {...props}>{children}</Link>;
  const onIntent = () => setIntent(true);
  // The phone menu focuses its first link when it opens; without a visible focus ring that is not the visitor's doing.
  const onFocus = (event) => event.currentTarget.matches(':focus-visible') && setIntent(true);
  return (
    <Link {...props} prefetch={intent ? null : false} onMouseEnter={onIntent} onTouchStart={onIntent} onFocus={onFocus}>
      {children}
    </Link>
  );
}
