/**
 * Fixed top reading-progress bar (gradient, scaleX driven by page scroll in CSS, see `.scroll-progress`).
 * Decorative (aria-hidden).
 *
 * @param {object} props
 * @param {string} [props.className]  Extra classes (e.g. override height `h-1`).
 */
export default function ScrollProgress({ className = '' }) {
  return (
    <div
      aria-hidden="true"
      data-scroll-progress=""
      className={`scroll-progress fixed inset-x-0 top-0 z-[80] h-[3px] origin-left bg-signal ${className}`}
    />
  );
}
