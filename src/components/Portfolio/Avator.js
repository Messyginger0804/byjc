import Image from 'next/image'
import React from 'react'
import profileCharacter from "@/components/Portfolio/assets/justme.png";
import siteMetadata from '@/utils/metaData';

// Inline, not from the icon sprite: /about and /contact show no other icons of it.
const LinkedIn = () => (
    <svg viewBox="0 0 1024 1024" width="1em" height="1em" fill="currentColor" aria-hidden="true">
        <path d="M880 112H144c-17.7 0-32 14.3-32 32v736c0 17.7 14.3 32 32 32h736c17.7 0 32-14.3 32-32V144c0-17.7-14.3-32-32-32zM349.3 793.7H230.6V411.9h118.7v381.8zm-59.3-434a68.8 68.8 0 1 1 68.8-68.8c-.1 38-30.9 68.8-68.8 68.8zm503.7 434H675.1V608c0-44.3-.8-101.2-61.7-101.2-61.7 0-71.2 48.2-71.2 98v188.9H423.7V411.9h113.8v52.2h1.6c15.8-30 54.5-61.7 112.3-61.7 120.2 0 142.3 79.1 142.3 181.9v209.4z"/>
    </svg>
);
const GitHub = () => (
    <svg viewBox="0 0 1024 1024" width="1em" height="1em" fill="currentColor" aria-hidden="true">
        <path d="M511.6 76.3C264.3 76.2 64 276.4 64 523.5 64 718.9 189.3 885 363.8 946c23.5 5.9 19.9-10.8 19.9-22.2v-77.5c-135.7 15.9-141.2-73.9-150.3-88.9C215 726 171.5 718 184.5 703c30.9-15.9 62.4 4 98.9 57.9 26.4 39.1 77.9 32.5 104 26 5.7-23.5 17.9-44.5 34.7-60.8-140.6-25.2-199.2-111-199.2-213 0-49.5 16.3-95 48.3-131.7-20.4-60.5 1.9-112.3 4.9-120 58.1-5.2 118.5 41.6 123.2 45.3 33-8.9 70.7-13.6 112.9-13.6 42.4 0 80.2 4.9 113.5 13.9 11.3-8.6 67.3-48.8 121.3-43.9 2.9 7.7 24.7 58.3 5.5 118 32.4 36.8 48.9 82.7 48.9 132.3 0 102.2-59 188.1-200 212.9a127.5 127.5 0 0 1 38.1 91v112.5c.8 9 0 17.9 15 17.9 177.1-59.7 304.6-227 304.6-424.1 0-247.2-200.4-447.3-447.5-447.3z"/>
    </svg>
);
const Contact = () => (
    <svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" stroke="currentColor" aria-hidden="true" className="dark:invert">
        <path fill="none" strokeWidth="2" d="M1,2 L22,2 L22,18 L14,18 L6,22 L6,18 L1,18 L1,2 Z M6,10 L7,10 L7,11 L6,11 L6,10 Z M11,10 L12,10 L12,11 L11,11 L11,10 Z M16,10 L17,10 L17,11 L16,11 L16,10 Z"/>
    </svg>
);

const socialClass =
    "grid h-12 w-12 place-items-center rounded-full glass text-2xl text-accent dark:text-accent-bright transition-all duration-300 hover:-translate-y-1 hover:bg-accent hover:text-white dark:hover:bg-accent-bright dark:hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:focus-visible:ring-accent-bright focus-visible:ring-offset-2 focus-visible:ring-offset-paper dark:focus-visible:ring-offset-ink";

function Avator() {
    return (
        <>
            {/* Animated gradient ring + glow (CSS only) */}
            <div className="relative mx-auto h-72 w-72 md:h-80 md:w-80 lg:h-96 lg:w-96">
                <div aria-hidden="true" className="absolute -inset-6 rounded-full bg-signal opacity-30 blur-3xl motion-safe:animate-pulse" />
                {/* The spinning square's rotated bounds would widen the page; clip them to the ring. */}
                <div aria-hidden="true" className="absolute -inset-[6px] overflow-hidden rounded-full">
                    <div className="absolute inset-0 bg-[conic-gradient(from_0deg,#3568bd,#8b5cf6,#ffdb4d,#ff7a59,#3568bd)] motion-safe:animate-[spin_9s_linear_infinite]" />
                </div>
                <div className="absolute inset-0 overflow-hidden rounded-full bg-paper dark:bg-ink ring-4 ring-paper dark:ring-ink">
                    <Image
                        src={profileCharacter}
                        className="object-cover"
                        alt="Profile Character"
                        priority
                        fill
                        sizes="(min-width: 1024px) 384px, (min-width: 768px) 320px, 288px"
                    />
                </div>
            </div>
            <div className="flex justify-center gap-4 pt-8">
                <a href={siteMetadata.linkedin} target="_blank" rel="noopener noreferrer" aria-label="LinkedIn" className={socialClass}>
                    <LinkedIn />
                </a>
                <a href={siteMetadata.github} target="_blank" rel="noopener noreferrer" aria-label="GitHub" className={socialClass}>
                    <GitHub />
                </a>
                <a href={siteMetadata.contact} target="_blank" rel="noopener noreferrer" aria-label="Contact" className={socialClass}>
                    <Contact />
                </a>
            </div>
        </>
    )
}

export default Avator
