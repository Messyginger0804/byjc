
import siteMetadata from "@/utils/metaData";
import Avator from "@/components/Portfolio/Avator";

import { chapters } from "@/data/about";
import Timeline from "@/components/About/Timeline";
import JsonLd from "@/components/JsonLd";
import { Stagger, StaggerItem } from "@/components/Motion/Stagger";


export async function generateMetadata() {
    return {
        title: "About Me | by JC",
        description: "Learn more about JC Ashley, the developer behind Software by JC. Discover his journey, expertise, and passion for creating innovative software solutions.",
        keywords: [
            "About JC",
            "Jeremy Ashley",
            "Software by JC",
            "about software developer",
            "web developer background",
            "hire software developer"
        ],
        author: "JC Ashley",
        openGraph: {
            title: "About Me | by JC",
            description: "Learn more about Jeremy Ashley, the developer behind Software by JC. Discover his journey, expertise, and passion for creating innovative software solutions.",
            url: `${siteMetadata.siteUrl}/about`,
            siteName: siteMetadata.title,
            locale: "en_US",
            type: "website",
            images: [
                {
                    url: `${siteMetadata.siteUrl}/about-images/justme.png`,
                    width: 1200,
                    height: 630,
                    alt: "Jeremy Ashley - Software by JC",
                },
            ],
        },
        twitter: {
            card: "summary_large_image",
            title: "About Me | Software by JC",
            description: "Learn more about Jeremy Ashley, the developer behind Software by JC. Discover his journey, expertise, and passion for creating innovative software solutions.",
            image: `${siteMetadata.siteUrl}/about-images/justme.png`,
        },
        alternates: {
            canonical: `${siteMetadata.siteUrl}/about`,
        },
    };
}


export default function AboutPage() {
    const jsonLd = {
        "@context": "https://schema.org",
        "@type": "AboutPage",
        "name": "About JC Ashley",
        "url": `${siteMetadata.siteUrl}/about`,
        "description": "Learn more about JC Ashley, the developer behind Software by JC.",
        "mainEntity": {
            "@type": "Person",
            "name": siteMetadata.author,
            "url": siteMetadata.siteUrl + "/portfolio",
            "sameAs": [
                siteMetadata.linkedin,
                siteMetadata.github,
                siteMetadata.twitter,
            ],
            "jobTitle": "Software Engineer",
        },
    };

    return (
        <>
            <JsonLd data={jsonLd} />
            <div className="container-page py-12 md:py-24">
                {/* Hero: editorial two-column */}
                <header className="grid items-center gap-12 lg:grid-cols-[1.15fr_1fr] lg:gap-20">
                    <div>
                        <p className="eyebrow text-gradient reveal-up" style={{ "--i": 0 }}>About / The person behind the code</p>
                        <h1 className="display-xl lg:text-[clamp(3rem,5.2vw,5rem)] mt-5 flex flex-wrap items-baseline gap-x-[0.25em]">
                            <span className="reveal-line"><span className="reveal-line-inner" style={{ "--i": 0 }}>Hey, I&rsquo;m</span></span>
                            <span className="inline-flex items-baseline gap-x-[0.25em] whitespace-nowrap">
                                <span className="reveal-line"><span className="reveal-line-inner text-gradient gradient-flow" style={{ "--i": 1 }}>JC</span></span>
                                <span className="reveal-up inline-block" style={{ "--i": 2 }} aria-hidden="true">😏</span>
                            </span>
                        </h1>
                        <blockquote className="reveal-up mt-10 border-l-2 border-accent dark:border-accent-bright pl-6" style={{ "--i": 2 }}>
                            <p className="font-display text-2xl md:text-3xl font-semibold leading-snug tracking-tight text-balance">
                                &ldquo;My family is at the heart of everything I do.&rdquo;
                            </p>
                        </blockquote>

                        <Stagger as="ul" className="mt-10 flex flex-wrap gap-2.5" aria-label="Facts about JC">
                            {chapters.map((chapter, index) => (
                                <StaggerItem as="li" y={12} key={chapter.id}>
                                    <a
                                        href={`#${chapter.id}`}
                                        className="inline-flex items-center gap-2 rounded-full glass px-4 py-2 text-sm font-semibold transition-all duration-300 hover:-translate-y-0.5 hover:bg-accent hover:text-white dark:hover:bg-accent-bright dark:hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:focus-visible:ring-accent-bright focus-visible:ring-offset-2 focus-visible:ring-offset-paper dark:focus-visible:ring-offset-ink"
                                    >
                                        <span className="eyebrow !tracking-wider !text-current opacity-70">0{index + 1}</span>
                                        {chapter.title}
                                    </a>
                                </StaggerItem>
                            ))}
                        </Stagger>
                    </div>
                    <div className="reveal-up flex flex-col items-center" style={{ "--i": 2 }}>
                        <Avator />
                    </div>
                </header>

                <Timeline />
            </div>
        </>
    );
}
