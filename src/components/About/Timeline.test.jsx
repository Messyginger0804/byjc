import React from 'react';
// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/components/Motion', () => {
  const Pass = ({ as: As = 'div', children, className }) => <As className={className}>{children}</As>;
  return { Reveal: Pass };
});
// eslint-disable-next-line @next/next/no-img-element
vi.mock('next/image', () => ({ default: ({ alt }) => <img data-next-image="" alt={alt} /> }));

// Imports are bare URLs here. The pair layout depends on the photos' shape, so give these their real sizes.
const size = vi.hoisted(() => (src, width, height) => ({ default: { src, width, height } }));
vi.mock('@/assets/images/timeline/iserviceweb-sticker-magic.webp', () => size('magic.webp', 520, 680));
vi.mock('@/assets/images/timeline/iserviceweb-sticker-change.webp', () => size('change.webp', 520, 680));
vi.mock('@/assets/images/timeline/chicken-dining-room.webp', () => size('chicken-dining-room.webp', 520, 391));
vi.mock('@/assets/images/timeline/utd-certificate.webp', () => size('utd-certificate.webp', 900, 704));

import { community, stack, timeline } from '@/data/about';
import Timeline from './Timeline';

afterEach(cleanup);

const headings = (level) => screen.getAllByRole('heading', { level }).map((h) => h.textContent);
const items = (list) => within(list).getAllByRole('listitem').map((li) => li.textContent);
const chapter = (container, id) => within(container.querySelector(`#${id}`));

describe('About timeline', () => {
  it('renders the four chapters in order under their anchors', () => {
    const { container } = render(<Timeline />);
    expect(headings(2)).toEqual(['Before code', 'The work', 'The stack', 'Community']);
    expect([...container.querySelectorAll('section')].map((s) => s.id)).toEqual(['before-code', 'the-work', 'the-stack', 'community']);
  });

  it('renders the entry headings in order', () => {
    render(<Timeline />);
    expect(headings(3)).toEqual([
      'Service industry',
      'Discovered coding on freeCodeCamp',
      'DFW Software Consulting',
      'iServiceWeb',
      'Onix Media',
      'Craft Digital',
      'Front end',
      'Back end',
      'Infrastructure',
      'AI tools',
      'Testing',
      'Dallas Software Developers',
      'Commit Your Code',
    ]);
    expect(screen.queryByText('Family Man')).toBeNull();
  });

  it('shows role, period and labelled tech chips on an employer entry', () => {
    render(<Timeline />);
    const entry = screen.getByRole('heading', { level: 3, name: 'iServiceWeb' }).closest('li');
    expect(within(entry).getByText('Lead Intern Engineer')).toBeTruthy();
    expect(within(entry).getByText('Mar 2024 - Sep 2024')).toBeTruthy();
    const tech = within(entry).getByRole('list', { name: 'Tech at iServiceWeb' });
    expect(within(tech).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Node.js', 'Stripe']);
  });

  it('names each stack list exactly after its group', () => {
    const { container } = render(<Timeline />);
    const lists = chapter(container, 'the-stack').getAllByRole('list');
    expect(lists.map((list) => list.getAttribute('aria-label'))).toEqual(['Front end', 'Back end', 'Infrastructure', 'AI tools', 'Testing']);
  });

  it('lists every stack item under its group', () => {
    const { container } = render(<Timeline />);
    const lists = chapter(container, 'the-stack').getAllByRole('list');
    expect(lists.map(items)).toEqual(stack.map((group) => group.items));
  });

  it('renders the tech of every job', () => {
    const { container } = render(<Timeline />);
    const work = chapter(container, 'the-work');
    for (const job of timeline.filter((entry) => entry.chapter === 'the-work')) {
      expect(items(work.getByRole('list', { name: `Tech at ${job.org}` }))).toEqual(job.tech);
    }
  });

  it('renders every image of an entry with its alt', () => {
    render(<Timeline />);
    const entries = [...timeline.map((e) => [e.org ?? e.label, e.images]), ...community.map((c) => [c.title, c.images])];
    for (const [name, images = []] of entries) {
      const card = screen.getByRole('heading', { level: 3, name }).closest('[data-card]');
      expect(within(card).queryAllByRole('img').map((img) => img.getAttribute('alt')).slice(0, images.length)).toEqual(images.map((i) => i.alt));
    }
    const service = screen.getByRole('heading', { level: 3, name: 'Service industry' }).closest('[data-card]');
    expect(within(service).getAllByRole('img').length).toBeGreaterThan(1);
  });

  it('shows the DFW logo and a link to its website', () => {
    render(<Timeline />);
    const card = screen.getByRole('heading', { level: 3, name: 'DFW Software Consulting' }).closest('[data-card]');
    expect(within(card).getByRole('img', { name: 'DFW Software Consulting logo' })).toBeTruthy();
    const link = within(card).getByRole('link', { name: /Visit dfwsc\.com/ });
    expect(link.getAttribute('href')).toBe('https://dfwsc.com');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(card.querySelector('[data-collage]')).toBeNull();
  });

  it('shows both iServiceWeb sticker photos, lead first, and a link to its website', () => {
    render(<Timeline />);
    const card = screen.getByRole('heading', { level: 3, name: 'iServiceWeb' }).closest('[data-card]');
    const images = within(card).getAllByRole('img');
    expect(images.map((img) => img.getAttribute('alt'))).toEqual([
      'Round purple sticker reading \u201cLet\u2019s make magic. Online\u201d and \u201cPowered by iServiceWeb\u201d',
      'A hand holding a round black iserviceweb sticker reading \u201cYup, I change things!\u201d over a laptop keyboard',
    ]);
    const link = within(card).getByRole('link', { name: /Visit iserviceweb\.io/ });
    expect(link.getAttribute('href')).toBe('https://www.iserviceweb.io');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('sets two photos with a portrait lead side by side, and only those', () => {
    render(<Timeline />);
    const collage = (name) => screen.getByRole('heading', { level: 3, name }).closest('[data-card]').querySelector('[data-collage]');
    const pair = collage('iServiceWeb');
    expect(pair.getAttribute('data-collage')).toBe('pair');
    expect([...pair.querySelectorAll('.collage-tiles > img')].map((img) => img.getAttribute('src'))).toEqual(['magic.webp', 'change.webp']);
    expect(pair.querySelector('.collage-lead')).toBeNull();
    expect(collage('Commit Your Code').getAttribute('data-collage')).toBe('');
  });

  it('sets certificates in two rows, each certificate beside a photo', () => {
    render(<Timeline />);
    const card = screen.getByRole('heading', { level: 3, name: 'Discovered coding on freeCodeCamp' }).closest('[data-card]');
    const collage = card.querySelector('[data-collage]');
    expect(collage.getAttribute('data-collage')).toBe('certs');
    const rows = [...collage.querySelectorAll('.collage-tiles')].map((row) => [...row.children].map((img) => img.getAttribute('alt')));
    const alts = timeline.find((e) => e.label === 'Discovered coding on freeCodeCamp').images.map((i) => i.alt);
    expect(rows).toEqual([alts.slice(0, 2), alts.slice(2)]);
  });

  it('lays the photos with a cut-out out as a grid, the landscape one double wide', () => {
    render(<Timeline />);
    const card = screen.getByRole('heading', { level: 3, name: 'Service industry' }).closest('[data-card]');
    const collage = card.querySelector('[data-collage]');
    expect(collage.getAttribute('data-collage')).toBe('mosaic');
    expect([...collage.querySelectorAll('.wide')].map((img) => img.getAttribute('src'))).toEqual(['chicken-dining-room.webp']);
    expect(collage.querySelectorAll('.collage-tiles > img')).toHaveLength(9);
  });

  it('shows the Craft Digital logo and website link, styled as the DFW one, and no photo', () => {
    render(<Timeline />);
    const card = (name) => screen.getByRole('heading', { level: 3, name }).closest('[data-card]');
    const craft = card('Craft Digital');
    expect(within(craft).getAllByRole('img').map((img) => img.getAttribute('alt'))).toEqual(['Craft Digital logo']);
    expect(craft.querySelector('[data-collage]')).toBeNull();
    const link = within(craft).getByRole('link', { name: /Visit craftdigital\.ai/ });
    expect(link.getAttribute('href')).toBe('https://www.craftdigital.ai');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(link.className).toBe(within(card('DFW Software Consulting')).getByRole('link').className);
    expect(link.className).toBe(within(card('iServiceWeb')).getByRole('link').className);
  });

  it('stands a cut-out in the card corner, unframed, after the framed photos', () => {
    render(<Timeline />);
    const entry = timeline.find((e) => e.label === 'Service industry');
    const cutouts = entry.images.filter((image) => image.cutout);
    expect(cutouts).toHaveLength(1);
    const card = screen.getByRole('heading', { level: 3, name: 'Service industry' }).closest('[data-card]');
    const stage = card.querySelector('[data-cutouts]');
    // The card clips the figure, so its straight cut edges sit on the card's own border.
    expect(card.className).toContain('overflow-hidden');
    expect(card.className).toContain('items-start');
    expect(within(stage).getAllByRole('img').map((img) => img.getAttribute('alt'))).toEqual(cutouts.map((image) => image.alt));
    const cutout = within(stage).getByRole('img', { name: cutouts[0].alt });
    expect(cutout.className).toBe('collage-cut');
    expect(cutout.closest('.collage-lead, .collage-tiles')).toBeNull();
    const framed = within(card).getByRole('img', { name: entry.images[1].alt });
    expect(framed.matches('.collage-tiles > img')).toBe(true);
    expect(framed.compareDocumentPosition(stage) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  // next/image is a client component: every use is written twice into the static document (markup and page data).
  it('draws every collage photo as a plain lazy image, never through next/image', () => {
    const { container } = render(<Timeline />);
    const images = [...container.querySelectorAll('[data-collage] img')];
    for (const img of images) {
      expect(img.hasAttribute('data-next-image')).toBe(false);
      expect(img.getAttribute('src')).toBeTruthy();
      expect(img.getAttribute('loading')).toBe('lazy');
      expect(img.getAttribute('decoding')).toBe('async');
    }
    // One element per photo: a wrapper around each would be written twice too.
    for (const img of images) expect(img.parentElement.className).not.toMatch(/collage-(photo|lead)/);
  });
});
