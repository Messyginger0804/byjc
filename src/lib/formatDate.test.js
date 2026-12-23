import { describe, expect, it } from 'vitest';
import { BLOG_TIME_ZONE, formatPaddedDate, formatShortDate } from './formatDate.js';

// The expected strings are what date-fns 4 printed for `MMM d, yyyy` and `MMM dd, yyyy` in the blog's time zone.
const INSTANTS = [
    ['an ordinary afternoon', '2026-05-14T18:30:00.000Z', 'May 14, 2026', 'May 14, 2026'],
    ['one minute before Chicago midnight (CST)', '2026-01-15T05:59:00.000Z', 'Jan 14, 2026', 'Jan 14, 2026'],
    ['Chicago midnight (CST)', '2026-01-15T06:00:00.000Z', 'Jan 15, 2026', 'Jan 15, 2026'],
    ['one minute before Chicago midnight (CDT)', '2026-07-15T04:59:00.000Z', 'Jul 14, 2026', 'Jul 14, 2026'],
    ['Chicago midnight (CDT)', '2026-07-15T05:00:00.000Z', 'Jul 15, 2026', 'Jul 15, 2026'],
    ['before the clocks go forward', '2026-03-08T07:59:00.000Z', 'Mar 8, 2026', 'Mar 08, 2026'],
    ['after the clocks go forward', '2026-03-08T08:00:00.000Z', 'Mar 8, 2026', 'Mar 08, 2026'],
    ['the night after the clocks go forward', '2026-03-09T04:59:00.000Z', 'Mar 8, 2026', 'Mar 08, 2026'],
    ['the first 01:30 when the clocks go back', '2026-11-01T06:30:00.000Z', 'Nov 1, 2026', 'Nov 01, 2026'],
    ['the second 01:30 when the clocks go back', '2026-11-01T07:30:00.000Z', 'Nov 1, 2026', 'Nov 01, 2026'],
    ['the night after the clocks go back', '2026-11-02T05:59:00.000Z', 'Nov 1, 2026', 'Nov 01, 2026'],
    ['a leap day', '2028-02-29T12:00:00.000Z', 'Feb 29, 2028', 'Feb 29, 2028'],
    ['a leap day that is already March in UTC', '2028-03-01T05:59:00.000Z', 'Feb 29, 2028', 'Feb 29, 2028'],
    ['New Year in UTC, still the old year in Chicago', '2027-01-01T05:59:00.000Z', 'Dec 31, 2026', 'Dec 31, 2026'],
    ['New Year in Chicago', '2027-01-01T06:00:00.000Z', 'Jan 1, 2027', 'Jan 01, 2027'],
    ['a single-digit day', '2026-09-03T17:00:00.000Z', 'Sep 3, 2026', 'Sep 03, 2026'],
    ['an offset instead of Z', '2026-09-01T02:00:00+09:00', 'Aug 31, 2026', 'Aug 31, 2026'],
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

describe.each([
    ['formatShortDate', formatShortDate, 0],
    ['formatPaddedDate', formatPaddedDate, 1],
])('%s', (_name, formatter, which) => {
    it.each(INSTANTS)('prints the day in Chicago: %s', (_case, iso, ...printed) => {
        const expected = printed[which];
        expect(formatter(iso)).toBe(expected);
        expect(formatter(new Date(iso))).toBe(expected);
        expect(formatter(JSON.parse(JSON.stringify({ at: new Date(iso) })).at)).toBe(expected);
        expect(formatter(new Date(iso).getTime())).toBe(expected);
    });

    it('covers every month name', () => {
        for (let month = 0; month < 12; month += 1) {
            const iso = new Date(Date.UTC(2026, month, 10, 18)).toISOString();
            expect(formatter(iso)).toBe(`${MONTHS[month]} 10, 2026`);
        }
    });

    // A string that names no zone is Chicago time, as when a post is saved (dateUtils).
    it.each([
        ['2026-05-14', 'May 14, 2026', 'May 14, 2026'],
        ['2026-05-14T23:30', 'May 14, 2026', 'May 14, 2026'],
        ['2026-01-01T00:15:00', 'Jan 1, 2026', 'Jan 01, 2026'],
    ])('reads %s as Chicago time', (value, ...printed) => {
        expect(formatter(value)).toBe(printed[which]);
    });

    it.each([undefined, '', 'not a date', '2026-13-40', new Date(Number.NaN), Number.NaN])('returns "" for %s', (value) => {
        expect(formatter(value)).toBe('');
    });

    // new Date(null) is the epoch, so the pages show that date today.
    it('shows the epoch for null, as the pages do', () => {
        expect(formatter(null)).toBe(['Dec 31, 1969', 'Dec 31, 1969'][which]);
    });
});

it('names the blog time zone', () => {
    expect(BLOG_TIME_ZONE).toBe('America/Chicago');
});
