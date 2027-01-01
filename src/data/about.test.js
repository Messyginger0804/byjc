import { describe, expect, it } from 'vitest';

import resumeData, { earlierCareer } from '@/data/resumeData';
import * as about from './about';

const strings = (value) => {
  if (typeof value === 'string') return [value];
  if (value && typeof value === 'object') return Object.values(value).flatMap(strings);
  return [];
};

const duration = (company) => [...resumeData, ...earlierCareer].find((job) => job.company === company).duration;

const familyWords = /\b(father|kids|children|dad|son|sons|daughter|daughters)\b/i;

describe('about data', () => {
  it('orders the timeline: service industry first, then each role', () => {
    expect(about.timeline.map((e) => e.org ?? e.label)).toEqual([
      'Service industry',
      'Discovered coding on freeCodeCamp',
      'DFW Software Consulting',
      'iServiceWeb',
      'Onix Media',
      'Craft Digital',
    ]);
    expect(about.timeline.map((e) => e.chapter)).toEqual([...Array(2).fill('before-code'), ...Array(4).fill('the-work')]);
    expect(about.chapters.map((c) => [c.id, c.title])).toEqual([
      ['before-code', 'Before code'],
      ['the-work', 'The work'],
      ['the-stack', 'The stack'],
      ['community', 'Community'],
    ]);
  });

  it('takes every employer period from resumeData', () => {
    const employers = about.timeline.filter((e) => e.org);
    expect(employers).toHaveLength(4);
    for (const entry of employers) expect(entry.period).toBe(duration(entry.org));
    expect(about.timeline.filter((e) => !e.org).map((e) => e.period)).toEqual(['15+ years, until 2022', undefined]);
  });

  it('tells the before-code chapter as the service industry, then freeCodeCamp', () => {
    const [service, coding, ...rest] = about.timeline.filter((e) => e.chapter === 'before-code');
    expect(rest).toEqual([]);
    expect(service).toMatchObject({
      label: 'Service industry',
      role: 'Employee to Store Manager',
      period: '15+ years, until 2022',
      text: 'I spent more than 15 years in the service industry, first as an employee and then as a manager, including six years running a store for ALDI. It’s where I learned to communicate, lead a team, and take care of the person in front of me. Nobody files a ticket when the line is out the door.',
    });
    expect(coding.label).toBe('Discovered coding on freeCodeCamp');
    expect(coding.period).toBeUndefined();
    expect(coding.text).toBe('I found freeCodeCamp, started building things, and didn’t want to stop. I finished the full-stack web development bootcamp at UT Dallas in February 2023 and earned freeCodeCamp’s Responsive Web Design certificate in January 2024. I showed up with a manager’s habits and a beginner’s commit history.');
  });

  it('gives every image a source and a non-empty alt', () => {
    const images = [...about.timeline, ...about.community].flatMap((e) => e.images ?? []);
    expect(images.length).toBeGreaterThan(0);
    for (const image of images) {
      expect(image.src).toBeTruthy();
      expect(image.alt.trim()).not.toBe('');
    }
  });

  it('assigns the collage sizes, logos and website links', () => {
    const counts = [...about.timeline, ...about.community].map((e) => [e.org ?? e.label ?? e.title, e.images?.length ?? 0]);
    expect(counts).toEqual([
      ['Service industry', 11],
      ['Discovered coding on freeCodeCamp', 4],
      ['DFW Software Consulting', 0],
      ['iServiceWeb', 2],
      ['Onix Media', 1],
      ['Craft Digital', 0],
      ['Dallas Software Developers', 10],
      ['Commit Your Code', 9],
    ]);
    expect(about.timeline.filter((e) => e.logo).map((e) => e.org)).toEqual(['DFW Software Consulting', 'Craft Digital']);
    expect(about.timeline.filter((e) => e.link).map((e) => [e.org, e.link.href])).toEqual([
      ['DFW Software Consulting', 'https://dfwsc.com'],
      ['iServiceWeb', 'https://www.iserviceweb.io'],
      ['Craft Digital', 'https://www.craftdigital.ai'],
    ]);
  });

  it('leads the service industry with the Chicken Express shirt, and shows the CYC badge only in its collage image', () => {
    const [service] = about.timeline;
    expect(service.images[0].alt).toContain('Chicken Express');
    expect(service.images.filter((image) => image.cutout)).toHaveLength(1);
    expect(about.community[1].images.filter((image) => /badge/i.test(image.alt))).toHaveLength(1);
  });

  it('shows the service industry photos as Chicken Express, then Samsung, then ALDI', () => {
    const [service] = about.timeline;
    expect(service.images.map((image) => String(image.src.src ?? image.src).split('/').pop())).toEqual([
      'chicken-express.webp',
      'red-polo.webp',
      'chicken-mascot.webp',
      'chicken-headset.webp',
      'chicken-ice-cream.webp',
      'chicken-dining-room.webp',
      'chicken-kitchen.webp',
      'samsung-team.webp',
      'samsung-floor.webp',
      'aldi-backroom.webp',
      'aldi-car.webp',
    ]);
  });

  it('shows the certificates beside the photos of learning to code, and no freeCodeCamp logo', () => {
    const coding = about.timeline.find((e) => e.label === 'Discovered coding on freeCodeCamp');
    expect(coding.images.map((image) => String(image.src.src ?? image.src).split('/').pop())).toEqual([
      'utd-certificate.webp',
      'dev-talk-selfie.webp',
      'freecodecamp-certificate.webp',
      'vscode.webp',
    ]);
  });

  it('uses the About title for Craft Digital', () => {
    expect(about.timeline.find((e) => e.org === 'Craft Digital').role).toBe('Senior Full-Stack AI Engineer');
  });

  it('groups the stack', () => {
    expect(about.stack.map((g) => [g.name, g.items])).toEqual([
      ['Front end', ['React', 'Next.js', 'Vue', 'Svelte', 'Vite']],
      ['Back end', ['Node.js', 'FastAPI', 'Fastify', 'PostgreSQL', 'Drizzle']],
      ['Infrastructure', ['Docker', 'Coolify', 'NGINX', 'Cloudflare', 'Proxmox']],
      ['AI tools', ['Claude', 'Codex', 'Gemini', 'Ollama']],
      ['Testing', ['Cypress', 'Pytest', 'Vitest']],
    ]);
  });

  it('throws for a company that is not in resumeData', () => {
    expect(() => about.periodFor('Initech')).toThrow(/Initech.*resumeData/);
  });

  it('keeps percentages and family details out', () => {
    const text = strings({ ...about }).join('\n');
    expect(text).not.toContain('%');
    expect(text).not.toMatch(familyWords);
  });

  it('matches family wording as whole words only', () => {
    for (const sample of ['Dad of three', 'My SON', 'two sons', 'a daughter', 'Daughters']) expect(sample).toMatch(familyWords);
    expect('a person, one reason, Sonnet, daddy issues').not.toMatch(familyWords);
  });
});
