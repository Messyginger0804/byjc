import siteMetadata from '@/utils/metaData';
import React from 'react';
import Linkedin from '../Header/svgs/LinkedIn';
import GitHub from '../Header/svgs/GitHub';

// Inline, not from the icon sprite: the header is on every page, and this one icon would make each first visit
// download the whole sprite.
const Discord = () => (
    <svg viewBox="0 0 24 24" width={20} height={20} fill="currentColor" aria-hidden="true" className="fill-[#5865F2]">
        <path d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z" />
    </svg>
);

const linkClass =
    'relative flex h-10 w-10 items-center justify-center rounded-full transition-all duration-300 ' +
    'hover:-translate-y-0.5 hover:bg-dark/5 hover:shadow-[0_0_24px_-2px_rgba(107,155,255,0.55)] dark:hover:bg-white/10';

/**
 * Social icon links (LinkedIn, GitHub, Discord) with hover glow and a CSS-only tooltip.
 * Always renders; hide it responsively from the parent (e.g. `hidden sm:block`).
 * @param {{ className?: string }} props
 */
const Socials = ({ className = '' }) => {
    const items = [
        { name: 'LinkedIn', href: siteMetadata.linkedin, icon: <Linkedin className="!w-5" /> },
        { name: 'GitHub', href: siteMetadata.github, icon: <GitHub className="!w-5 dark:fill-light" /> },
        { name: 'Discord', href: siteMetadata.discord, icon: <Discord /> },
    ];

    return (
        <ul className={`flex items-center gap-1 ${className}`}>
            {items.map(({ name, href, icon }) => (
                <li key={name} className="group/social relative">
                    <a className={linkClass} target="_blank" rel="noopener noreferrer" href={href} aria-label={name}>
                        {icon}
                    </a>
                    <span
                        aria-hidden="true"
                        className="eyebrow pointer-events-none absolute left-1/2 top-full z-10 mt-1 -translate-x-1/2 translate-y-1 whitespace-nowrap rounded-md bg-ink px-2 py-1 !text-[10px] !text-white opacity-0 transition-all duration-200 group-hover/social:translate-y-0 group-hover/social:opacity-100"
                    >
                        {name}
                    </span>
                </li>
            ))}
        </ul>
    );
};

export default Socials;
