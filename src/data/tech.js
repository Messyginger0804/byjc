/* 
MISSING ICONS → add custom SVGs later if desired:
- Alembic (currently using outlined Python logo as fallback)
- Pytest (using Python icon as fallback)
- Vitest (using Vite icon as fallback)
- PM2 (using Node.js icon as fallback)
- Debian (using Linux icon as fallback)
- WSL (using Linux icon as fallback)
*/

import Icon from '@/components/Elements/Icon';

export const frontTech = [
  { name: 'React', icon: <Icon name="react" className="text-2xl" />, docs: 'https://react.dev/' },
  { name: 'Next.js', icon: <Icon name="nextjs" className="text-2xl" />, docs: 'https://nextjs.org/docs' },
  { name: 'Tailwind CSS', icon: <Icon name="vite" className="text-2xl" />, docs: 'https://tailwindcss.com/docs' },
  { name: 'Redux / Zustand', icon: <Icon name="react" className="text-2xl" />, docs: 'https://redux.js.org/' },
  { name: 'React Query / TanStack Query', icon: <Icon name="react" className="text-2xl" />, docs: 'https://tanstack.com/query/latest' },
  { name: 'Shopify', icon: <Icon name="shopify" className="text-2xl" />, docs: 'https://shopify.dev/docs' },
  { name: 'Shopify Hydrogen', icon: <Icon name="react" className="text-2xl" />, docs: 'https://shopify.dev/docs/storefronts/headless/hydrogen' },
  { name: 'Headless UI / Component Libraries', icon: <Icon name="react" className="text-2xl" />, docs: 'https://headlessui.com/' },
  { name: 'Vue.js', icon: <Icon name="vue" className="text-2xl" />, docs: 'https://vuejs.org/guide/introduction.html' },
  { name: 'Svelte', icon: <Icon name="svelte" className="text-2xl" />, docs: 'https://svelte.dev/docs' },
  { name: 'Vite', icon: <Icon name="vite" className="text-2xl" />, docs: 'https://vitejs.dev/guide/' },
  { name: 'AlpineJS', icon: <Icon name="alpinejs" className="text-2xl" />, docs: 'https://alpinejs.dev/' },
  { name: 'MDX', icon: <Icon name="mdx" className="text-2xl" />, docs: 'https://mdxjs.com/' },
];

export const backTech = [
  { name: 'Node.js (Express)', icon: <Icon name="nodejs" className="text-2xl" />, docs: 'https://expressjs.com/' },
  { name: 'Python', icon: <Icon name="python" className="text-2xl" />, docs: 'https://docs.python.org/3/' },
  { name: 'FastAPI', icon: <Icon name="fastapi" className="text-2xl" />, docs: 'https://fastapi.tiangolo.com/' },
  { name: 'Fastify', icon: <Icon name="fastify" className="text-2xl" />, docs: 'https://fastify.dev/docs/latest/' },
  { name: 'Prisma ORM', icon: <Icon name="prisma" className="text-2xl" />, docs: 'https://www.prisma.io/docs' },
  { name: 'Drizzle ORM', icon: <Icon name="prisma" className="text-2xl" />, docs: 'https://orm.drizzle.team/' },
  { name: 'REST APIs / GraphQL', icon: <Icon name="nodejs" className="text-2xl" />, docs: 'https://graphql.org/learn/' },
  { name: 'Stripe API / Webhooks', icon: <Icon name="nodejs" className="text-2xl" />, docs: 'https://docs.stripe.com/' },
  { name: 'Temporal', icon: <Icon name="nodejs" className="text-2xl" />, docs: 'https://docs.temporal.io/' },
  { name: 'n8n', icon: <Icon name="nodejs" className="text-2xl" />, docs: 'https://docs.n8n.io/' },
  { name: 'SQLite', icon: <Icon name="sqlite" className="text-2xl" />, docs: 'https://www.sqlite.org/docs.html' },
  { name: 'PostgreSQL', icon: <Icon name="postgresql" className="text-2xl" />, docs: 'https://www.postgresql.org/docs/' },
  { name: 'Supabase', icon: <Icon name="supabase" className="text-2xl" />, docs: 'https://supabase.com/docs' },
  { name: 'MongoDB', icon: <Icon name="mongodb" className="text-2xl" />, docs: 'https://www.mongodb.com/docs/' },
  { name: 'Alembic', icon: <Icon name="python" className="text-2xl" />, docs: 'https://alembic.sqlalchemy.org/en/latest/' },
];

export const devOpsTech = [
  { name: 'Docker', icon: <Icon name="docker" className="text-2xl" />, docs: 'https://docs.docker.com/' },
  { name: 'Docker Compose', icon: <Icon name="docker" className="text-2xl" />, docs: 'https://docs.docker.com/compose/' },
  { name: 'Coolify', icon: <Icon name="docker" className="text-2xl" />, docs: 'https://coolify.io/docs/' },
  { name: 'Traefik', icon: <Icon name="linux" className="text-2xl" />, docs: 'https://doc.traefik.io/traefik/' },
  { name: 'NGINX', icon: <Icon name="nginx" className="text-2xl" />, docs: 'https://nginx.org/en/docs/' },
  { name: 'Cloudflare (DNS, SSL, Email Routing)', icon: <Icon name="cloudflare" className="text-2xl" />, docs: 'https://developers.cloudflare.com/' },
  { name: 'Proxmox', icon: <Icon name="proxmox" className="text-2xl" />, docs: 'https://pve.proxmox.com/wiki/Main_Page' },
  { name: 'CI/CD Pipelines (GitHub Actions)', icon: <Icon name="github-actions" className="text-2xl" />, docs: 'https://docs.github.com/en/actions' },
  { name: 'Gitea Runners', icon: <Icon name="gitea" className="text-2xl" />, docs: 'https://docs.gitea.com/usage/actions/overview' },
  { name: 'Tailscale', icon: <Icon name="linux" className="text-2xl" />, docs: 'https://tailscale.com/kb' },
  { name: 'Vercel / Netlify', icon: <Icon name="nextjs" className="text-2xl" />, docs: 'https://vercel.com/docs' },
  { name: 'Linux Server Administration', icon: <Icon name="linux" className="text-2xl" />, docs: 'https://linuxjourney.com/' },
  { name: 'PM2', icon: <Icon name="nodejs" className="text-2xl" />, docs: 'https://pm2.keymetrics.io/docs/usage/quick-start/' },
  { name: 'Cron Jobs', icon: <Icon name="clock" className="text-2xl" />, docs: 'https://man7.org/linux/man-pages/man5/crontab.5.html' },
];

export const aiTech = [
  { name: 'Claude Code', icon: <Icon name="claude" className="text-2xl" />, docs: 'https://docs.anthropic.com/en/docs/claude-code/overview' },
  { name: 'Codex CLI', icon: <Icon name="openai" className="text-2xl" />, docs: 'https://github.com/openai/codex' },
  { name: 'LLM-powered Features & AI Agents', icon: <Icon name="claude" className="text-2xl" />, docs: 'https://docs.anthropic.com/' },
  { name: 'Claude', icon: <Icon name="claude" className="text-2xl" />, docs: 'https://docs.anthropic.com/' },
  {
    name: 'OpenCode',
    icon: (
      <span className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-current text-[10px] font-black leading-none">
        OC
      </span>
    ),
    docs: 'https://opencode.ai/'
  },
  { name: 'Codex', icon: <Icon name="openai" className="text-2xl" />, docs: 'https://openai.com/index/introducing-codex/' },
  { name: 'Gemini', icon: <Icon name="gemini" className="text-2xl" />, docs: 'https://ai.google.dev/' },
  { name: 'Ollama', icon: <Icon name="ollama" className="text-2xl" />, docs: 'https://ollama.com/library' },
  { name: 'PyTorch', icon: <Icon name="pytorch" className="text-2xl" />, docs: 'https://pytorch.org/docs/stable/index.html' },
  { name: 'TensorFlow', icon: <Icon name="tensorflow" className="text-2xl" />, docs: 'https://www.tensorflow.org/learn' },
];

export const testTech = [
  { name: 'Cypress', icon: <Icon name="cypress" className="text-2xl" />, docs: 'https://docs.cypress.io/' },
  { name: 'Pytest', icon: <Icon name="python" className="text-2xl" />, docs: 'https://docs.pytest.org/en/stable/' },
  { name: 'Vitest', icon: <Icon name="vite" className="text-2xl" />, docs: 'https://vitest.dev/guide/' },
];

export const toolsTech = [
  { name: 'VS Code', icon: <Icon name="vscode" className="text-2xl" />, docs: 'https://code.visualstudio.com/docs' },
  { name: 'Git', icon: <Icon name="github" className="text-2xl" />, docs: 'https://git-scm.com/doc' },
  { name: 'GitHub', icon: <Icon name="github" className="text-2xl" />, docs: 'https://docs.github.com/en' },
  { name: 'Gitea', icon: <Icon name="gitea" className="text-2xl" />, docs: 'https://docs.gitea.com/' },
  { name: 'Postman / Insomnia', icon: <Icon name="vscode" className="text-2xl" />, docs: 'https://learning.postman.com/docs/introduction/overview/' },
  { name: 'Docker CLI', icon: <Icon name="docker" className="text-2xl" />, docs: 'https://docs.docker.com/reference/cli/docker/' },
  { name: 'Bash / Shell Scripting', icon: <Icon name="linux" className="text-2xl" />, docs: 'https://www.gnu.org/software/bash/manual/' },
  { name: 'Linux', icon: <Icon name="linux" className="text-2xl" />, docs: 'https://www.kernel.org/doc/html/latest/' },
  { name: 'Debian', icon: <Icon name="debian" className="text-2xl" />, docs: 'https://www.debian.org/doc/' },
  { name: 'Windows', icon: <Icon name="windows" className="text-2xl" />, docs: 'https://learn.microsoft.com/en-us/windows/' },
  { name: 'Markdown', icon: <Icon name="markdown" className="text-2xl" />, docs: 'https://www.markdownguide.org/' },
];

export const businessTech = [
  { name: 'Stripe (Payments, Invoicing, ACH)', icon: <Icon name="nodejs" className="text-2xl" />, docs: 'https://docs.stripe.com/' },
  { name: 'Multi-tenant SaaS Architecture', icon: <Icon name="postgresql" className="text-2xl" />, docs: 'https://learn.microsoft.com/en-us/azure/architecture/guide/multitenant/overview' },
  { name: 'Billing Systems (Proration, Subscriptions)', icon: <Icon name="nodejs" className="text-2xl" />, docs: 'https://docs.stripe.com/billing/subscriptions/prorations' },
  { name: 'E-commerce Systems (Shopify, Headless)', icon: <Icon name="react" className="text-2xl" />, docs: 'https://shopify.dev/docs/storefronts/headless' },
];
