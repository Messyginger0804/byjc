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
      'ALDI USA',
      'Career change',
      'DFW Software Consulting',
      'iServiceWeb',
      'Onix Media',
      'Craft Digital',
    ]);
    expect(about.timeline.map((e) => e.chapter)).toEqual([...Array(3).fill('before-code'), ...Array(4).fill('the-work')]);
    expect(about.chapters.map((c) => [c.id, c.title])).toEqual([
      ['before-code', 'Before code'],
      ['the-work', 'The work'],
      ['the-stack', 'The stack'],
      ['community', 'Community'],
    ]);
  });

  it('takes every employer period from resumeData', () => {
    const employers = about.timeline.filter((e) => e.org);
    expect(employers).toHaveLength(5);
    for (const entry of employers) expect(entry.period).toBe(duration(entry.org));
    for (const entry of about.timeline.filter((e) => !e.org)) expect(entry.period).toBeUndefined();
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
