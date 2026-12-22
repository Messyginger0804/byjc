import React from 'react';
// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/components/Motion', () => {
  const Pass = ({ as: As = 'div', children, className }) => <As className={className}>{children}</As>;
  return { Reveal: Pass };
});
// eslint-disable-next-line @next/next/no-img-element
vi.mock('next/image', () => ({ default: ({ alt }) => <img alt={alt} /> }));

import { stack, timeline } from '@/data/about';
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
      'ALDI USA',
      'Career change',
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

  it('renders the chapter images', () => {
    const { container } = render(<Timeline />);
    const community = chapter(container, 'community');
    expect(community.getByRole('img', { name: 'Dallas Software Developer Meetup' })).toBeTruthy();
    expect(community.getByRole('img', { name: 'Commit Your Code Conference' })).toBeTruthy();
    expect(chapter(container, 'before-code').getByRole('img', { name: 'Service industry work' })).toBeTruthy();
  });
});
