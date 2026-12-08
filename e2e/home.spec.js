import { expect, test } from '@playwright/test';

// Regression guard for the React #418 hydration error seen on the live home page (Lighthouse, mobile, 2026-12-07).
// The error has not been reproduced locally, so this checks the conditions most likely to cause a server/client
// mismatch: a phone viewport, a time zone and locale away from the server's, and a dark colour scheme.
const HYDRATION_ERROR = /hydrat|Minified React error #4(18|23|25)|did not match/i;

const conditions = [
  { name: 'desktop defaults', options: {} },
  {
    name: 'phone, Chicago time zone, dark scheme',
    options: {
      viewport: { width: 412, height: 823 },
      isMobile: true,
      hasTouch: true,
      timezoneId: 'America/Chicago',
      locale: 'en-US',
      colorScheme: 'dark',
    },
  },
  { name: 'Tokyo time zone, German locale, reduced motion', options: { timezoneId: 'Asia/Tokyo', locale: 'de-DE', reducedMotion: 'reduce' } },
];

for (const { name, options } of conditions) {
  test(`home page hydrates without errors: ${name}`, async ({ browser }) => {
    const context = await browser.newContext(options);
    const page = await context.newPage();
    const problems = [];
    const blocked = [];
    // Scripts and chunks only. Aborted /_rsc prefetches are normal and say nothing about hydration.
    page.on('requestfailed', (request) => {
      if (request.url().includes('/_next/static/')) blocked.push(`failed ${request.url()}`);
    });
    page.on('response', (response) => {
      if (response.status() >= 400 && response.url().includes('/_next/')) blocked.push(`${response.status()} ${response.url()}`);
    });
    page.on('console', (message) => {
      if (message.type() === 'error' || message.type() === 'warning') problems.push(message.text());
    });
    page.on('pageerror', (error) => problems.push(error.message));

    await page.goto('/');
    await expect(page.getByRole('heading', { level: 2, name: /Fresh from the blog/i })).toBeVisible();
    // Let hydration and the deferred client effects run before reading the console.
    await page.waitForLoadState('networkidle');
    // Positive proof that client code ran: the footer clock is filled in only after mount. Without this a page
    // whose scripts never loaded (for example Next dev blocking the origin) would pass the check below.
    await expect(page.getByRole('contentinfo')).toContainText(/\d{1,2}:\d{2}\s?[AP]M/);
    expect(blocked).toEqual([]);
    await page.waitForTimeout(1000);

    expect(problems.filter((text) => HYDRATION_ERROR.test(text))).toEqual([]);
    await context.close();
  });
}
