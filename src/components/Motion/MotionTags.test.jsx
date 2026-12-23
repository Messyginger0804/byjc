import React from 'react';
// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { Reveal, Stagger, StaggerItem } from './index';

afterEach(cleanup);

describe('markup of the entrance wrappers', () => {
  it.each(['section', 'li', 'h2', 'dl'])('renders the tag it is asked for: %s', (tag) => {
    render(<><Reveal as={tag}>r</Reveal><Stagger as={tag}><StaggerItem as={tag}>i</StaggerItem></Stagger></>);
    expect(screen.getByText('r').tagName).toBe(tag.toUpperCase());
    expect(screen.getByText('i').tagName).toBe(tag.toUpperCase());
    expect(screen.getByText('i').parentElement.tagName).toBe(tag.toUpperCase());
  });

  it('hides nothing by itself: only the class of the head script does', () => {
    const html = renderToStaticMarkup(<><Reveal>r</Reveal><Stagger><StaggerItem>i</StaggerItem></Stagger></>);
    expect(html).toBe('<div data-reveal="">r</div><div data-stagger="0.07"><div data-reveal="item">i</div></div>');
  });

  it('carries a delay, an offset and the caller\'s own style', () => {
    const html = renderToStaticMarkup(<><Reveal delay={0.1} y={12} style={{ color: 'red' }}>r</Reveal><StaggerItem y={8}>i</StaggerItem></>);
    expect(html).toBe('<div data-reveal="" style="--reveal-y:12px;animation-delay:0.1s;color:red">r</div><div data-reveal="item" style="--reveal-y:8px">i</div>');
  });
});
