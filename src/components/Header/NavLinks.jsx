'use client';

import { useLayoutEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import SiteLink from '@/components/Navigation/SiteLink';
import { normalizePathname } from '@/lib/routePath';
import { navItems, externalNavItem, isActivePath } from './navItems';

/**
 * Desktop pill links. The pill is part of the active link, so it is in the server HTML; when another link becomes
 * active it slides there from the place and width of the previous one.
 * @param {{ baseUrl?: string }} props
 */
export default function NavLinks({ baseUrl = '' }) {
  const pathname = normalizePathname(usePathname());
  const pillRef = useRef(null);
  const previous = useRef(null);

  useLayoutEffect(() => {
    const pill = pillRef.current;
    const from = previous.current;
    const item = pill?.closest('li');
    const to = item && { left: item.offsetLeft, width: item.offsetWidth };
    previous.current = to ?? null;
    if (!from || !to || from.left === to.left) return;
    if (!pill.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    pill.animate(
      [
        { transform: `translateX(${from.left - to.left}px)`, width: `${from.width}px` },
        { transform: 'none', width: `${to.width}px` },
      ],
      { duration: 400, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    );
  }, [pathname]);

  return (
    <ul className="flex items-center gap-0.5">
      {navItems.map(({ label, path }) => {
        const active = isActivePath(pathname, path);
        return (
          <li key={path}>
            <SiteLink
              href={`${baseUrl}${path}`}
              aria-current={active ? 'page' : undefined}
              className={`relative isolate block rounded-full px-4 py-2 text-sm font-medium transition-colors duration-300 active:scale-95 ${
                active
                  ? 'text-white'
                  : 'text-dark/70 hover:bg-dark/5 hover:text-dark dark:text-white/70 dark:hover:bg-white/10 dark:hover:text-white'
              }`}
            >
              {active && (
                <span
                  ref={pillRef}
                  aria-hidden="true"
                  className="absolute inset-0 -z-10 rounded-full bg-ink shadow-[0_6px_20px_-6px_rgba(53,104,189,0.6)] dark:bg-white/15 dark:shadow-[0_0_0_1px_rgba(255,255,255,0.12)]"
                />
              )}
              {label}
            </SiteLink>
          </li>
        );
      })}
      <li>
        <a
          href={externalNavItem.href}
          target="_blank"
          rel="noopener noreferrer"
          className="block rounded-full px-4 py-2 text-sm font-medium text-dark/70 transition-colors duration-300 hover:bg-dark/5 hover:text-dark dark:text-white/70 dark:hover:bg-white/10 dark:hover:text-white"
        >
          {externalNavItem.label} <span aria-hidden="true">&#8599;</span>
          <span className="sr-only"> (DFW Software Consulting, opens in a new tab)</span>
        </a>
      </li>
    </ul>
  );
}
