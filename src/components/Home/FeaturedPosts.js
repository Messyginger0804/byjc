import { assignFeaturedSlots } from './featuredSlots';
import { FEATURED_SLOT_MAIN, FEATURED_SLOT_SECONDARY_1, FEATURED_SLOT_SECONDARY_2 } from '@/lib/constants';
import React from 'react'
import BlogLayoutOne from '../Blog/BlogLayoutOne';
import BlogLayoutTwo from '../Blog/BlogLayoutTwo';
import Link from 'next/link';
import { Stagger, StaggerItem } from '../Motion';
import { SectionIntro } from '../Home/styles';

function FeaturedPosts({ blogs }) {
    const slotMap = assignFeaturedSlots(blogs);

    return (
        <section className="featured-section container-page mt-20 md:mt-28">
            <div className="flex items-end justify-between gap-4">
                <SectionIntro eyebrow="Handpicked" title="Featured Posts" />
                <Link
                    className="font-mono-jb text-xs uppercase tracking-[0.2em] text-accent dark:text-accent-bright hover:underline underline-offset-4 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:focus-visible:ring-accent-bright focus-visible:ring-offset-2"
                    href='/categories/all'
                >
                    View all &rarr;
                </Link>
            </div>
 
            <Stagger className="grid grid-cols-1 lg:grid-cols-2 gap-5 md:gap-6 mt-8 md:mt-10">
                {slotMap[FEATURED_SLOT_MAIN] && (
                    <StaggerItem className="lg:row-span-2 min-h-[24rem]">
                        <BlogLayoutOne blog={slotMap[FEATURED_SLOT_MAIN]} />
                    </StaggerItem>
                )}
                {slotMap[FEATURED_SLOT_SECONDARY_1] && (
                    <StaggerItem>
                        <BlogLayoutTwo blog={slotMap[FEATURED_SLOT_SECONDARY_1]} />
                    </StaggerItem>
                )}
                {slotMap[FEATURED_SLOT_SECONDARY_2] && (
                    <StaggerItem>
                        <BlogLayoutTwo blog={slotMap[FEATURED_SLOT_SECONDARY_2]} />
                    </StaggerItem>
                )}
            </Stagger>
        </section>
    )
}

export default FeaturedPosts
