import React from 'react';
// @vitest-environment jsdom
import { cleanup, createEvent, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import MotionProvider from './MotionProvider';
import { Magnetic, Reveal, ScrollProgress, Stagger, StaggerItem, TiltCard } from './index';

const stubEnv = ({ fine = true, reduced = false } = {}) => {
  window.matchMedia = (q) => ({
    matches: q.includes('prefers-reduced-motion') ? reduced : fine,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
};

beforeEach(() => {
  window.IntersectionObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  window.ResizeObserver = window.IntersectionObserver;
  stubEnv();
});
afterEach(cleanup);

const wrap = (ui) => <MotionProvider>{ui}</MotionProvider>;

// jsdom's pointer events drop clientX and clientY, so set them on the event explicitly.
const move = (el, clientX, clientY) => {
  el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 });
  const event = createEvent.pointerMove(el);
  Object.defineProperties(event, { clientX: { value: clientX }, clientY: { value: clientY } });
  fireEvent(el, event);
};

describe('Reveal / Stagger', () => {
  it('Reveal renders children in the requested tag, defaults to div and passes other props on', () => {
    const { container } = render(
      wrap(<><Reveal as="section" className="c" id="here" aria-label="x">hi</Reveal><Reveal delay={0.1}>yo</Reveal></>),
    );
    const section = container.querySelector('section.c');
    expect(section.textContent).toBe('hi');
    expect(section.id).toBe('here');
    expect(section.getAttribute('aria-label')).toBe('x');
    expect(screen.getByText('yo').tagName).toBe('DIV');
  });

  it('Stagger and StaggerItem render nested children in the requested tags', () => {
    const { container } = render(
      wrap(
        <Stagger as="ul" stagger={0.1} delay={0.2} className="list" aria-label="things">
          <StaggerItem as="li" y={10} className="one">a</StaggerItem>
          <div><StaggerItem>b</StaggerItem></div>
        </Stagger>,
      ),
    );
    expect(container.querySelector('ul.list[aria-label="things"] > li.one').textContent).toBe('a');
    expect(screen.getByText('b').tagName).toBe('DIV');
  });
});

describe('Magnetic', () => {
  it('is a plain wrapper with reduced motion', () => {
    stubEnv({ reduced: true });
    const { container } = render(wrap(<Magnetic className="k"><b>x</b></Magnetic>));
    expect(container.firstChild.className).toContain('inline-block k');
    move(container.firstChild, 80, 20);
    expect(container.firstChild.style.transform).toBe('');
  });

  it('is a plain wrapper on coarse pointers, without className', () => {
    stubEnv({ fine: false });
    const { container } = render(wrap(<Magnetic>x</Magnetic>));
    expect(container.firstChild.className.trim()).toBe('inline-block');
    move(container.firstChild, 80, 20);
    expect(container.firstChild.style.transform).toBe('');
  });

  it('follows the pointer and returns when it leaves', async () => {
    const { container } = render(wrap(<Magnetic strength={0.5}>x</Magnetic>));
    const el = container.firstChild;
    move(el, 80, 20);
    await waitFor(() => expect(el.style.transform).toMatch(/translate/));
    fireEvent.pointerLeave(el);
    await waitFor(() => expect(el.style.transform).toMatch(/^(none)?$/));
  });
});

describe('TiltCard', () => {
  it('keeps the same DOM shape when disabled', () => {
    stubEnv({ reduced: true });
    const { container } = render(wrap(<TiltCard className="card">kid</TiltCard>));
    expect(container.firstChild.className).toBe('card');
    move(container.firstChild.firstChild, 80, 20);
    expect(container.firstChild.firstChild.style.transform).toBe('');
    expect(container.querySelector('span[aria-hidden]')).toBeTruthy();
  });

  it('tilts towards the pointer with a glare, and lies flat again when it leaves', async () => {
    const { container } = render(wrap(<TiltCard max={10}>kid</TiltCard>));
    const card = screen.getByText('kid');
    const glare = container.querySelector('span[aria-hidden="true"]');
    expect(card.className).toContain('relative');
    move(card, 80, 20);
    await waitFor(() => expect(card.style.transform).toMatch(/rotateX\([\d.]+deg\) rotateY\([\d.]+deg\)/));
    expect(glare.style.backgroundImage).toContain('at 80% 20%');
    fireEvent.pointerLeave(card);
    await waitFor(() => expect(card.style.transform).toMatch(/^(none)?$/));
  });
});

describe('ScrollProgress', () => {
  it.each([false, true])('renders a decorative bar with extra classes (reduced motion: %s)', (reduced) => {
    stubEnv({ reduced });
    const { container } = render(wrap(<ScrollProgress className="h-1" />));
    const bar = container.firstChild;
    expect(bar.getAttribute('aria-hidden')).toBe('true');
    expect(bar.className).toContain('h-1');
    expect(bar.className).toContain('origin-left');
  });
});
