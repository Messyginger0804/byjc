import { entranceStyle } from './Reveal';

/**
 * Container that staggers its `StaggerItem` children in when scrolled into view (once).
 *
 * @param {object} props
 * @param {string} [props.as='div']
 * @param {number} [props.stagger=0.07]  Seconds between children.
 * @param {number} [props.delay=0]       Seconds before the first child.
 * @param {string} [props.className]
 */
export function Stagger({ as: Tag = 'div', stagger = 0.07, delay = 0, className, children, ...rest }) {
  return (
    <Tag className={className} data-stagger={stagger} data-stagger-delay={delay || undefined} {...rest}>
      {children}
    </Tag>
  );
}

/**
 * Child of `Stagger`, at any depth. Comes in with its container, after the items before it.
 *
 * @param {object} props
 * @param {string} [props.as='div']
 * @param {number} [props.y=24]
 * @param {string} [props.className]
 */
export function StaggerItem({ as: Tag = 'div', y = 24, className, style, children, ...rest }) {
  return (
    <Tag className={className} data-reveal="item" style={entranceStyle({ y }, style)} {...rest}>
      {children}
    </Tag>
  );
}
