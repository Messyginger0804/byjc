import resumeData, { earlierCareer } from "@/data/resumeData";
import service from "../../public/about-images/serviceCollege.png";
import cyc from "../../public/about-images/cyc.png";
import dsd from "../../public/about-images/dsd2.png";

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
        text: "I spent more than 15 years in the service industry, first as an employee and then as a manager. It’s where I learned to communicate, adapt, and take care of the person in front of me. Nobody files a ticket when the line is out the door.",
        image: service,
        alt: "Service industry work",
    },
    employer("before-code", "ALDI USA", "Store Manager", {
        text: "Six years as a store manager, leading a team and putting customers first. The leadership part of my job started here, long before I knew what a pull request was.",
    }),
    {
        chapter: "before-code",
        label: "Career change",
        text: "I changed careers into software development and became a UTD alum. I showed up with a manager’s habits and a beginner’s commit history.",
    },
    employer("the-work", "DFW Software Consulting", "CTO & Founder", {
        text: "I founded DFW Software Consulting in 2023 and still run it. It’s my own consultancy: SaaS products, internal tools, integrations and automation for small businesses and teams.",
        tech: ["React", "Next.js", "FastAPI", "PostgreSQL", "Docker", "Coolify", "NGINX", "Cloudflare"],
    }),
    employer("the-work", "iServiceWeb", "Lead Intern Engineer", {
        text: "Promoted to Lead Intern Engineer within three months. I led a team of three interns, ran code reviews, helped set development standards, and built Node.js services, authentication and Stripe payment flows. Code review turned out to be coaching with better tooling.",
        tech: ["Node.js", "Stripe"],
    }),
    employer("the-work", "Onix Media", "Full Stack Developer", {
        text: "Full-stack work from the front end to the deploy. I automated content publishing, helped move legacy WordPress sites to React and Next.js, built APIs and integrations, worked on inventory and order systems, and looked after Linux deployments with NGINX and CI/CD.",
        tech: ["React", "Next.js", "Linux", "NGINX", "CI/CD"],
    }),
    // The title differs from resumeData.js on purpose.
    employer("the-work", "Craft Digital", "Senior Full-Stack AI Engineer", {
        text: "I build production applications, integrations and LLM-powered features for clients, across the stack: front ends, APIs, databases, infrastructure, deployment, and the support that comes after launch. My pair programmers are Claude Code and Codex. They never ask to go to lunch.",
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
        image: dsd,
        alt: "Dallas Software Developer Meetup",
    },
    {
        title: "Commit Your Code",
        text: "I’ve been to Commit Your Code twice. It’s still the only conference I’ve ever attended, so it remains undefeated.",
        image: cyc,
        alt: "Commit Your Code Conference",
    },
];
