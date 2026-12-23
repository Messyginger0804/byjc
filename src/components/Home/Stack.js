import { Stagger, StaggerItem } from "@/components/Motion";
import { aiTech, backTech, devOpsTech, frontTech, testTech, toolsTech } from "@/data/tech";
import { SectionIntro, sectionShell } from "./styles";

// Compact picks per group from src/data/tech.js, by name, so icons and labels stay in sync with that file.
const GROUPS = [
    { label: "Frontend", items: frontTech, pick: ["React", "Next.js", "Vue.js", "Svelte", "Vite"] },
    { label: "Backend", items: backTech, pick: ["Node.js (Express)", "FastAPI", "Fastify", "PostgreSQL", "Drizzle ORM"] },
    { label: "DevOps", items: devOpsTech, pick: ["Docker", "Coolify", "NGINX", "Cloudflare (DNS, SSL, Email Routing)", "Proxmox"] },
    { label: "AI", items: aiTech, pick: ["Claude", "Codex", "Gemini", "Ollama"] },
    { label: "Testing", items: testTech, pick: ["Cypress", "Pytest", "Vitest"] },
    { label: "Tools", items: toolsTech, pick: ["Git", "GitHub", "VS Code", "Linux"] },
];

// The icon slot of every chip, styled once on the grid: as a class on each slot it would be repeated in the HTML and
// in the server component payload. `li>span>span` is the lettered stand-in of a tool without an icon.
const ICON_SLOTS =
    "[&_li>span]:flex [&_li>span]:h-5 [&_li>span]:w-5 [&_li>span]:items-center [&_li>span]:justify-center [&_li>span]:text-accent dark:[&_li>span]:text-accent-bright [&_li>span>svg]:h-5 [&_li>span>svg]:w-5 [&_li>span>span]:h-5 [&_li>span>span]:w-5 [&_li>span>span]:text-[8px]";

const SHORT = { "Cloudflare (DNS, SSL, Email Routing)": "Cloudflare", "Node.js (Express)": "Node.js" };

export default function Stack() {
    return (
        <section className={sectionShell} aria-labelledby="stack-heading">
            <SectionIntro eyebrow="Toolbox" id="stack-heading" title={<>What I <span className="text-gradient">work with</span></>} />
            <Stagger className={`mt-10 grid gap-4 sm:grid-cols-2 md:mt-12 md:gap-6 lg:grid-cols-3 ${ICON_SLOTS}`}>
                {GROUPS.map((g) => {
                    const tools = g.pick.map((n) => g.items.find((t) => t.name === n)).filter(Boolean);
                    return (
                        <StaggerItem key={g.label}>
                            <div className="stack-card glass-card h-full p-5 md:p-6">
                                <h3 className="eyebrow mb-4">{g.label}</h3>
                                <ul className="flex flex-wrap gap-2">
                                    {tools.map((t) => (
                                        <li key={t.name} className="glass inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-sm font-medium">
                                            <span aria-hidden="true">{t.icon}</span>
                                            {SHORT[t.name] || t.name}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        </StaggerItem>
                    );
                })}
            </Stagger>
        </section>
    );
}
