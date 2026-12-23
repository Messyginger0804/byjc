/**
 * Subtle scroll parallax (transform only) for a hero image, driven by CSS (`.parallax-media` in globals.css).
 * The image is rendered server-side as children, so it is never gated behind JS (LCP safe).
 */
export default function ParallaxMedia({ className = '', children }) {
    return (
        <div className={className}>
            <div className="parallax-media absolute inset-x-0 -top-[6%] h-[112%]">{children}</div>
        </div>
    );
}
