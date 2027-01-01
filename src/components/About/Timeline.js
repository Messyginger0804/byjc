import { Reveal } from "@/components/Motion";
import { chapters, community, stack, stackIntro, timeline } from "@/data/about";

function Chips({ items, label }) {
    return (
        <ul aria-label={label} className="chips mt-5 flex flex-wrap gap-2">
            {items.map((item) => (
                <li key={item}>{item}</li>
            ))}
        </ul>
    );
}

// Anything taller than 3:4 is trimmed to it, so one tall photo cannot tower over its row.
const ratioOf = ({ src }) => Math.round(Math.max(src.width / src.height || 1, 0.75) * 1000) / 1000;

// No width or height on framed photos: globals.css gives each its box (aspect-ratio and width) before it loads, and the
// two attributes would be written twice per photo. The cut-out keeps them.
// A plain <img>, not next/image: that is a client component, so each use would also be written into the page data, with
// a srcset of seven widths. These files are already sized for the page. Frame, size, tilt and hover are CSS under
// "About collages" in globals.css, because utilities and wrappers would repeat per photo.
function Photo({ image, className, style }) {
    const { src, alt, position } = image;
    return (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src.src ?? src} {...(image.cutout && { width: src.width, height: src.height })} alt={alt} loading="lazy" decoding="async" {...(className && { className })} {...((style || position) && { style: position ? { ...style, objectPosition: position } : style })} />
    );
}

// --r is written only where it differs from the 0.75 that globals.css gives a tile. `wide` marks a landscape photo,
// which the grid gives two columns.
function Tiles({ images }) {
    return (
        <div className="collage-tiles">
            {images.map((image, index) => {
                const r = ratioOf(image);
                return <Photo key={index} image={image} className={r > 1 ? "wide" : undefined} style={r === 0.75 ? undefined : { "--r": r }} />;
            })}
        </div>
    );
}

// A large lead photo with the others just overlapping its lower edge, in rows of equal height. With a cut-out it is a
// grid instead: the lead takes two by two cells, and the cut-out the two by two in the card's bottom right corner. Its
// sides are straight edges, so it runs over the card's padding to the border, and the card clips.
function Collage({ images }) {
    const [lead, ...others] = images;
    // Two photos with a portrait lead would stack into a tall column, so they stand side by side instead.
    if (others.length === 1 && lead.src.height > lead.src.width && !images.some((image) => image.cutout)) {
        return (
            <div data-collage="pair">
                <Tiles images={images} />
            </div>
        );
    }
    // Certificates must show whole: rows of one certificate and one photo, each row one height.
    if (lead.certificate) {
        return (
            <div data-collage="certs">
                <Tiles images={images.slice(0, 2)} />
                <Tiles images={images.slice(2)} />
            </div>
        );
    }
    const framed = others.filter((image) => !image.cutout);
    const cutouts = others.filter((image) => image.cutout);
    const size = cutouts.length > 0 ? "mosaic" : "";
    return (
        // Box and layout are CSS on data-collage, for the same reason as Photo.
        <div data-collage={size}>
            {/* --w: never draw the lead wider than its file. */}
            <Photo image={lead} className={lead.cutout ? "collage-cut" : "collage-lead"} style={{ "--r": ratioOf(lead), "--w": `${lead.src.width}px` }} />
            {framed.length > 0 && <Tiles images={framed} />}
            {cutouts.length > 0 && (
                <div data-cutouts>
                    {cutouts.map((image) => (
                        <Photo key={image.alt} image={image} className="collage-cut" />
                    ))}
                </div>
            )}
        </div>
    );
}

// The website link stands under the entry's logo or, where there is none, under its photos.
function Brand({ logo, link, children }) {
    return (
        <div className="flex flex-col items-center gap-5">
            {logo && (
                // eslint-disable-next-line @next/next/no-img-element -- see Photo above: a fixed, pre-sized file
                <img src={logo.src.src ?? logo.src} width={logo.src.width} height={logo.src.height} alt={logo.alt} loading="lazy" decoding="async" className="h-auto w-56 max-w-full" />
            )}
            {children}
            <a
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-full glass px-5 py-2.5 font-semibold text-accent dark:text-accent-bright"
            >
                {link.label} <span aria-hidden="true">&#8599;</span>
                <span className="sr-only"> (opens in a new tab)</span>
            </a>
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
                        <span aria-hidden="true" className="timeline-dot" />
                        <div data-card className={`glass-card rounded-3xl p-5 sm:p-6 md:p-10 ${entry.images?.some((image) => image.cutout) ? "overflow-hidden " : ""}${entry.images ? `grid items-start gap-8 ${entry.images.some((image) => image.cutout || image.certificate) ? "lg:grid-cols-[1fr_2fr]" : "lg:grid-cols-2"}` : entry.logo ? "grid items-center gap-8 lg:grid-cols-[1fr_18rem]" : ""}`}>
                            <div>
                                {entry.period && <p className="eyebrow">{entry.period}</p>}
                                <h3 className="display-md mt-2 text-balance">{entry.org ?? entry.label}</h3>
                                {entry.role && <p className="mt-2 text-lg font-semibold text-accent dark:text-accent-bright">{entry.role}</p>}
                                <p className="mt-4 max-w-3xl text-base leading-relaxed text-muted md:text-lg">{entry.text}</p>
                                {entry.tech && <Chips items={entry.tech} label={`Tech at ${entry.org}`} />}
                            </div>
                            {entry.link ? (
                                <Brand logo={entry.logo} link={entry.link}>{entry.images && <Collage images={entry.images} />}</Brand>
                            ) : (
                                entry.images && <Collage images={entry.images} />
                            )}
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
                        <Chips items={group.items} label={group.name} />
                    </Reveal>
                ))}
            </div>
        </>
    );
}

function Community() {
    return (
        <div className="grid items-start gap-6 md:grid-cols-2 md:gap-10">
            {community.map((item) => (
                <Reveal key={item.title} className="glass rounded-3xl p-5 sm:p-6">
                    <div data-card>
                        <h3 className="display-md text-balance">{item.title}</h3>
                        <p className="mb-6 mt-4 text-base leading-relaxed text-muted md:text-lg">{item.text}</p>
                        <Collage images={item.images} />
                    </div>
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
