import intro from './avatars/intro.webp';
import thinking from './avatars/thinking.webp';
import lol from './avatars/lol.webp';

// URL strings: the avatar is keyed on them. Next imports an image as an object, the test runner as its URL.
export const AVATAR_DEFAULT = intro.src ?? intro;
export const AVATAR_THINKING = thinking.src ?? thinking;
export const AVATAR_LOL = lol.src ?? lol;

const btnFocus =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:focus-visible:ring-accent-bright focus-visible:ring-offset-2 focus-visible:ring-offset-paper dark:focus-visible:ring-offset-ink';
export const primaryBtn = `rounded-full bg-signal-cta px-7 py-3 font-semibold text-white shadow-glow transition-all duration-300 hover:scale-105 active:scale-95 ${btnFocus}`;
export const ghostBtn = `rounded-full border border-dark/20 px-7 py-3 font-semibold transition-all duration-300 hover:bg-dark hover:text-white active:scale-95 dark:border-white/25 dark:hover:bg-white dark:hover:text-ink ${btnFocus}`;
