/**
 * Below-the-fold scroll reveal (opacity + rise + blur -> sharp), once. Plain markup: the CSS is under "Entrances" in
 * globals.css, and features.js marks the element when it scrolls into view.
 * Do NOT use on the LCP element / above-the-fold hero text (use the CSS `.reveal-up` classes).
 *
 * @param {object} props
 * @param {string} [props.as='div']  Tag name rendered (e.g. 'section', 'li', 'h2').
 * @param {number} [props.delay=0]   Seconds.
 * @param {number} [props.y=24]      Starting offset in px.
 * @param {string} [props.className]
 * @param {React.ReactNode} props.children
 */
export default function Reveal({ as: Tag = 'div', delay = 0, y = 24, className, style, children, ...rest }) {
  const entrance = entranceStyle({ delay, y }, style);
  // No `style` prop at all when there is nothing to set: an undefined one is still written into the page data.
  return (
    <Tag className={className} data-reveal="" {...(entrance && { style: entrance })} {...rest}>
      {children}
    </Tag>
  );
}

/** Only what differs from the defaults in globals.css, to keep the documents small. */
export function entranceStyle({ delay = 0, y = 24 }, style) {
  if (!delay && y === 24) return style;
  return {
    ...(y !== 24 && { '--reveal-y': `${y}px` }),
    ...(delay && { animationDelay: `${delay}s` }),
    ...style,
  };
}
