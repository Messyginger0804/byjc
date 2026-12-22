import Image from "next/image";
import { Reveal } from "@/components/Motion";
import { chapters, community, stack, stackIntro, timeline } from "@/data/about";

function Chips({ items, label }) {
    return (
        <ul aria-label={label} className="mt-5 flex flex-wrap gap-2">
            {items.map((item) => (
                <li key={item} className="rounded-full glass px-3 py-1 text-sm font-semibold">{item}</li>
            ))}
        </ul>
    );
}

function Photo({ image, alt, sizes }) {
    return (
        <div className="overflow-hidden rounded-2xl">
            <Image src={image} alt={alt} sizes={sizes} className="h-auto w-full" />
        </div>
    );
}

function Entries({ entries }) {
    return (
        <div className="relative ml-3 md:ml-0">
            <span
                aria-hidden="true"
                className="absolute left-0 md:left-[11px] top-2 bottom-2 w-px bg-gradient-to-b from-accent via-violet to-amber opacity-70"
            />
            <ol className="space-y-10 md:space-y-14">
                {entries.map((entry) => (
                    <Reveal as="li" key={entry.org ?? entry.label} className="relative pl-6 sm:pl-8 md:pl-14">
                        <span
                            aria-hidden="true"
                            className="absolute -left-[5px] md:left-[6px] top-3 h-[11px] w-[11px] rounded-full bg-signal ring-4 ring-paper dark:ring-ink shadow-glow"
                        />
                        <div className={`glass-card rounded-3xl p-5 sm:p-6 md:p-10 ${entry.image ? "grid items-center gap-8 lg:grid-cols-[1fr_18rem]" : ""}`}>
                            <div>
                                {entry.period && <p className="eyebrow">{entry.period}</p>}
                                <h3 className="display-md mt-2 text-balance">{entry.org ?? entry.label}</h3>
                                {entry.role && <p className="mt-2 text-lg font-semibold text-accent dark:text-accent-bright">{entry.role}</p>}
                                <p className="mt-4 max-w-3xl text-base leading-relaxed text-muted md:text-lg">{entry.text}</p>
                                {entry.tech && <Chips items={entry.tech} label={`Tech at ${entry.org}`} />}
                            </div>
                            {entry.image && <Photo image={entry.image} alt={entry.alt} sizes="(max-width: 1024px) 80vw, 288px" />}
                        </div>
                    </Reveal>
                ))}
            </ol>
        </div>
    );
}

function Stack() {
    return (
        <>
            <p className="mb-10 max-w-3xl text-lg leading-relaxed text-muted md:text-xl">{stackIntro}</p>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {stack.map((group) => (
                    <Reveal key={group.name} className="glass rounded-3xl p-6">
                        <h3 className="font-display text-xl font-semibold">{group.name}</h3>
                        <Chips items={group.items} label={`${group.name} tools`} />
                    </Reveal>
                ))}
            </div>
        </>
    );
}

function Community() {
    return (
        <div className="grid gap-6 md:grid-cols-2 md:gap-10">
            {community.map((item) => (
                <Reveal key={item.title} className="glass rounded-3xl p-5 sm:p-6">
                    <Photo image={item.image} alt={item.alt} sizes="(max-width: 768px) 90vw, 560px" />
                    <h3 className="display-md mt-6 text-balance">{item.title}</h3>
                    <p className="mt-4 text-base leading-relaxed text-muted md:text-lg">{item.text}</p>
                </Reveal>
            ))}
        </div>
    );
}

const entriesFor = (id) => <Entries entries={timeline.filter((entry) => entry.chapter === id)} />;

export default function Timeline() {
    const content = {
        "before-code": entriesFor("before-code"),
        "the-work": entriesFor("the-work"),
        "the-stack": <Stack />,
        community: <Community />,
    };

    return (
        <div className="mt-24 space-y-24 md:mt-36 md:space-y-36">
            {chapters.map((chapter, index) => (
                <section key={chapter.id} id={chapter.id} aria-labelledby={`${chapter.id}-title`} className="scroll-mt-28">
                    <Reveal className="mb-10 md:mb-14">
                        <p className="eyebrow text-gradient">0{index + 1} / 0{chapters.length}</p>
                        <h2 id={`${chapter.id}-title`} className="display-lg mt-3 text-balance">{chapter.title}</h2>
                    </Reveal>
                    {content[chapter.id]}
                </section>
            ))}
        </div>
    );
}
