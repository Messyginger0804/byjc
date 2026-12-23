// Dates for pages and components. The zone is fixed, so the server and every browser print the same string.
import { BLOG_TIME_ZONE, parseBlogDateToUtc } from './dateUtils.js';

export { BLOG_TIME_ZONE };

const parts = (day) => new Intl.DateTimeFormat('en-US', { timeZone: BLOG_TIME_ZONE, year: 'numeric', month: 'short', day });
const SHORT = parts('numeric');
const PADDED = parts('2-digit');

// A time of day followed by Z or an offset. Without one, `new Date` would read a string in the machine's zone.
const NAMES_A_ZONE = /\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?\s*(?:Z|[+-]\d{2}(?::?\d{2})?)$/i;

function toDate(value) {
    if (typeof value !== 'string' || NAMES_A_ZONE.test(value)) return new Date(value);
    // NaN, not null: `new Date(null)` is the epoch.
    return new Date(parseBlogDateToUtc(value) ?? Number.NaN);
}

function print(formatter, value) {
    const date = toDate(value);
    if (Number.isNaN(date.getTime())) return '';
    const { month, day, year } = Object.fromEntries(formatter.formatToParts(date).map((part) => [part.type, part.value]));
    return `${month} ${day}, ${year}`;
}

/**
 * Both take a Date, a timestamp or an ISO string (also the string a Date becomes in JSON). A string that names no
 * zone is read as blog time. Input that is no date gives ''; null is the epoch, as with `new Date`.
 */

/** "May 4, 2026" (date-fns `MMM d, yyyy`). */
export const formatShortDate = (value) => print(SHORT, value);

/** "May 04, 2026" (date-fns `MMM dd, yyyy`). */
export const formatPaddedDate = (value) => print(PADDED, value);
