import sprite from '@/assets/icons/sprite.svg';
import spriteMore from '@/assets/icons/sprite-more.svg';

// Next gives the hashed URL as `src`; Vite (the tests) gives the URL itself.
const SPRITE = sprite.src ?? sprite;
const SPRITE_MORE = spriteMore.src ?? spriteMore;

// The symbols of sprite-more.svg. The home page draws none of them, so its visitors download sprite.svg alone.
const MORE = new Set([
    'shopify', 'alpinejs', 'mdx', 'sqlite', 'supabase', 'mongodb', 'pytorch', 'tensorflow',
    'github-actions', 'gitea', 'clock', 'debian', 'windows', 'markdown',
]);

/**
 * A decorative icon from the sprites in src/assets/icons/, drawn in the current text colour and 1em wide unless `size`
 * or CSS says otherwise. `name` is a symbol id in one of those files. Extra props go to the <svg>.
 */
export default function Icon({ name, size = '1em', ...props }) {
    return (
        <svg aria-hidden="true" fill="currentColor" width={size} height={size} {...props}>
            <use href={`${MORE.has(name) ? SPRITE_MORE : SPRITE}#${name}`} />
        </svg>
    );
}
