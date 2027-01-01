import resumeData, { earlierCareer } from "@/data/resumeData";
import chickenExpress from "@/assets/images/timeline/chicken-express.webp";
import redPolo from "@/assets/images/timeline/red-polo.webp";
import chickenMascot from "@/assets/images/timeline/chicken-mascot.webp";
import chickenHeadset from "@/assets/images/timeline/chicken-headset.webp";
import chickenIceCream from "@/assets/images/timeline/chicken-ice-cream.webp";
import chickenDiningRoom from "@/assets/images/timeline/chicken-dining-room.webp";
import chickenKitchen from "@/assets/images/timeline/chicken-kitchen.webp";
import cyc from "@/assets/images/timeline/cyc-collage.webp";
import dsd from "@/assets/images/timeline/dsd-collage.webp";
import aldiCar from "@/assets/images/timeline/aldi-car.webp";
import aldiBackroom from "@/assets/images/timeline/aldi-backroom.webp";
import samsungFloor from "@/assets/images/timeline/samsung-floor.webp";
import samsungTeam from "@/assets/images/timeline/samsung-team.webp";
import utdCertificate from "@/assets/images/timeline/utd-certificate.webp";
import fccCertificate from "@/assets/images/timeline/freecodecamp-certificate.webp";
import devTalkSelfie from "@/assets/images/timeline/dev-talk-selfie.webp";
import terminal from "@/assets/images/timeline/terminal.webp";
import onixSign from "@/assets/images/timeline/onix-sign.webp";
import craftCap from "@/assets/images/timeline/craft-cap.webp";
import meetupGroup from "@/assets/images/timeline/meetup-group.webp";
import meetupSpeaker from "@/assets/images/timeline/meetup-speaker.webp";
import meetupLaptop2023 from "@/assets/images/timeline/meetup-laptop-2023.webp";
import meetupPanel from "@/assets/images/timeline/meetup-panel-2023.webp";
import meetupLaptop2024 from "@/assets/images/timeline/meetup-laptop-2024.webp";
import meetupSign from "@/assets/images/timeline/meetup-sign.webp";
import meetupMic from "@/assets/images/timeline/meetup-mic.webp";
import dsdLogo from "@/assets/images/timeline/dsd-logo.webp";
import dsdCodeTogether from "@/assets/images/timeline/dsd-code-together.webp";
import dsdTalkFlyer from "@/assets/images/timeline/dsd-talk-flyer.webp";
import cycTalkAi from "@/assets/images/timeline/cyc-talk-ai.webp";
import cycTalkCareer from "@/assets/images/timeline/cyc-talk-career.webp";
import cycGroupIndoor from "@/assets/images/timeline/cyc-group-indoor.webp";
import cycTalkAudience from "@/assets/images/timeline/cyc-talk-audience.webp";
import cycRoomSelfie from "@/assets/images/timeline/cyc-room-selfie.webp";
import cycFireside from "@/assets/images/timeline/cyc-fireside.webp";
import cycGroupOutdoor from "@/assets/images/timeline/cyc-group-outdoor.webp";
import cycGroupSelfie from "@/assets/images/timeline/cyc-group-selfie.webp";
import stickerMagic from "@/assets/images/timeline/iserviceweb-sticker-magic.webp";
import stickerChange from "@/assets/images/timeline/iserviceweb-sticker-change.webp";
import dfwscLogo from "@/assets/images/timeline/dfwsc-logo.webp";

// The first image of a list leads its collage. `certificate: true` on the first of four lays the collage out as two rows
// of certificate and photo, nothing cropped. Optional per image: `position` (CSS object-position, used when a tall
// photo is trimmed) and `cutout` (transparent background, so no frame or rounded corners). Files are served as they are,
// so size them for the page (docs/context/assets.md).
// Employer dates live in resumeData.js only. A renamed company fails loudly instead of rendering no date.
export function periodFor(company) {
    const job = [...resumeData, ...earlierCareer].find((entry) => entry.company === company);
    if (!job) throw new Error(`periodFor: company "${company}" is not in src/data/resumeData.js`);
    return job.duration;
}

export const chapters = [
    { id: "before-code", title: "Before code" },
    { id: "the-work", title: "The work" },
    { id: "the-stack", title: "The stack" },
    { id: "community", title: "Community" },
];

const employer = (chapter, org, role, details) => ({ chapter, org, role, period: periodFor(org), ...details });

export const timeline = [
    {
        chapter: "before-code",
        label: "Service industry",
        role: "Employee to Store Manager",
        period: "15+ years, until 2022",
        text: "I spent more than 15 years in the service industry, first as an employee and then as a manager, including six years running a store for ALDI. It’s where I learned to communicate, lead a team, and take care of the person in front of me. Nobody files a ticket when the line is out the door.",
        images: [
            { src: chickenExpress, alt: "Standing in a kitchen store room, wearing a black Chicken Express shirt" },
            { src: redPolo, alt: "Two people posing together, one in a red polo and white apron" },
            { src: chickenMascot, alt: "A chicken mascot costume in a red shirt, arms spread, in front of a door" },
            { src: chickenHeadset, alt: "Selfie shouting at the camera, wearing a headset and a black Chicken Express polo" },
            { src: chickenIceCream, alt: "Eating an ice cream cone at the drive-thru window, wearing a headset" },
            { src: chickenDiningRoom, alt: "Two people in a selfie in the dining room, one in a red Chicken Express polo", position: "center top" },
            { src: chickenKitchen, alt: "Making a funny face in the restaurant kitchen" },
            { src: samsungTeam, alt: "Selfie with three people around a phone display table in a store", position: "center bottom" },
            { src: samsungFloor, alt: "Selfie on a store floor, wearing a blue Samsung shirt with a name tag" },
            { src: aldiBackroom, alt: "Selfie in a stock room, wearing a knit hat and an ALDI top" },
            { src: aldiCar, alt: "Selfie in a parked car, wearing a navy ALDI shirt", cutout: true },
        ],
    },
    {
        chapter: "before-code",
        label: "Discovered coding on freeCodeCamp",
        text: "I found freeCodeCamp, started building things, and didn’t want to stop. I finished the full-stack web development bootcamp at UT Dallas in February 2023 and earned freeCodeCamp’s Responsive Web Design certificate in January 2024. I showed up with a manager’s habits and a beginner’s commit history.",
        images: [
            { src: utdCertificate, alt: "Certificate from The University of Texas at Dallas awarded to Jeremy Ashley for completing the Full-Stack Web Development Bootcamp", certificate: true },
            { src: devTalkSelfie, alt: "Thumbs-up selfie with a laptop at a developer talk, a speaker at a podium behind" },
            { src: fccCertificate, alt: "freeCodeCamp Responsive Web Design certificate awarded to Jeremy Ashley, January 9, 2024" },
            { src: terminal, alt: "A monitor showing a Linux terminal with a list of disks" },
        ],
    },
    employer("the-work", "DFW Software Consulting", "CTO & Founder", {
        text: "I founded DFW Software Consulting in 2023 and still run it. It’s my own consultancy: SaaS products, internal tools, integrations and automation for small businesses and teams.",
        logo: { src: dfwscLogo, alt: "DFW Software Consulting logo" },
        link: { href: "https://dfwsc.com", label: "Visit dfwsc.com" },
        tech: ["React", "Next.js", "FastAPI", "PostgreSQL", "Docker", "Coolify", "NGINX", "Cloudflare"],
    }),
    employer("the-work", "iServiceWeb", "Lead Intern Engineer", {
        text: "Promoted to Lead Intern Engineer within three months. I led a team of three interns, ran code reviews, helped set development standards, and built Node.js services, authentication and Stripe payment flows. Code review turned out to be coaching with better tooling.",
        images: [
            { src: stickerMagic, alt: "Round purple sticker reading “Let’s make magic. Online” and “Powered by iServiceWeb”" },
            { src: stickerChange, alt: "A hand holding a round black iserviceweb sticker reading “Yup, I change things!” over a laptop keyboard" },
        ],
        link: { href: "https://www.iserviceweb.io", label: "Visit iserviceweb.io" },
        tech: ["Node.js", "Stripe"],
    }),
    employer("the-work", "Onix Media", "Full Stack Developer", {
        text: "Full-stack work from the front end to the deploy. I automated content publishing, helped move legacy WordPress sites to React and Next.js, built APIs and integrations, worked on inventory and order systems, and looked after Linux deployments with NGINX and CI/CD.",
        images: [
            { src: onixSign, alt: "Thumbs-up selfie in front of a framed Onix Media sign" },
        ],
        tech: ["React", "Next.js", "Linux", "NGINX", "CI/CD"],
    }),
    // The title differs from resumeData.js on purpose.
    employer("the-work", "Craft Digital", "Senior Full-Stack AI Engineer", {
        text: "I build production applications, integrations and LLM-powered features for clients, across the stack: front ends, APIs, databases, infrastructure, deployment, and the support that comes after launch. My pair programmers are Claude Code and Codex. They never ask to go to lunch.",
        images: [
            { src: craftCap, alt: "A white and dark green trucker cap with the craft_digital logo on a green background" },
        ],
        tech: ["Claude Code", "Codex"],
    }),
];

export const stackIntro = "The stack changes with the problem. Some of these I use every day, and some come out when the job calls for them.";

export const stack = [
    { name: "Front end", items: ["React", "Next.js", "Vue", "Svelte", "Vite"] },
    { name: "Back end", items: ["Node.js", "FastAPI", "Fastify", "PostgreSQL", "Drizzle"] },
    { name: "Infrastructure", items: ["Docker", "Coolify", "NGINX", "Cloudflare", "Proxmox"] },
    { name: "AI tools", items: ["Claude", "Codex", "Gemini", "Ollama"] },
    { name: "Testing", items: ["Cypress", "Pytest", "Vitest"] },
];

export const community = [
    {
        title: "Dallas Software Developers",
        text: "I’m a member of the Dallas Software Developers meetups, where I’ve given talks and learned plenty from people smarter than me.",
        images: [
            { src: dsd, alt: "Three photos: a speaker at a podium beside a slide, people gathered around a laptop under a Dallas Software Developers screen, and a large group posing in a meeting room" },
            { src: meetupGroup, alt: "Group selfie in a crowded room with people at tables" },
            { src: meetupSpeaker, alt: "Selfie in a meeting room while a person speaks at a podium beside a projected screen" },
            { src: meetupLaptop2023, alt: "Thumbs-up selfie beside a laptop, with a presenter at a podium behind" },
            { src: meetupPanel, alt: "Selfie in a large room of people seated at round tables" },
            { src: meetupLaptop2024, alt: "Selfie at a laptop in a room full of seated people" },
            { src: meetupSign, alt: "A standing sign that reads Developer Meetup with an arrow" },
            { src: meetupMic, alt: "Selfie holding a microphone, wearing green antlers" },
            { src: dsdLogo, alt: "The Dallas Software Developers logo" },
            { src: dsdCodeTogether, alt: "Dallas Software Developers flyer for a Code Together community hang out" },
            { src: dsdTalkFlyer, alt: "Flyer for an in-person talk titled Engineering the Branches Between Prompt and Outcome" },
        ],
    },
    {
        title: "Commit Your Code",
        text: "I’ve been to Commit Your Code twice. It’s still the only conference I’ve ever attended, so it remains undefeated.",
        images: [
            { src: cyc, alt: "Three photos: a group around a table, a large crowd posing together, and a Commit Your Code conference badge" },
            { src: cycTalkAi, alt: "A speaker on stage beside a slide titled JavaScript-Powered AI, seen from the audience" },
            { src: cycTalkCareer, alt: "A speaker on stage beside a projected slide, seen from behind the audience" },
            { src: cycGroupIndoor, alt: "A large group standing and kneeling together indoors" },
            { src: cycTalkAudience, alt: "An audience facing a screen about timeless strategies for becoming successful" },
            { src: cycRoomSelfie, alt: "Thumbs-up selfie in front of a seated crowd" },
            { src: cycFireside, alt: "Two people seated on stage in front of a large dark screen" },
            { src: cycGroupOutdoor, alt: "A large group posing outside a glass-fronted building" },
            { src: cycGroupSelfie, alt: "Group selfie of six people wearing lanyards in a busy lobby" },
        ],
    },
];
