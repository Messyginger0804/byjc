import { expect, test } from '@playwright/test';

// Icons come from sprite files that the page refers to, and art imported by code from hashed build assets.
// Both only show in a real browser against the production build.
const PAGES = ['/', '/portfolio'];
const DISCORD = 'rgb(88, 101, 242)';

// Icons that are laid out but have no shape: their symbol did not load or is not there.
const emptyIcons = () => [...document.querySelectorAll('svg > use')]
  .filter((use) => use.ownerSVGElement.getClientRects().length > 0 && use.getBBox().width === 0)
  .map((use) => use.getAttribute('href'));

for (const theme of ['light', 'dark']) {
  test(`every icon is drawn, under the content security policy, in the ${theme} theme`, async ({ page }) => {
    const sprite = [];
    const refused = [];
    page.on('response', (response) => { if (/sprite[^/]*\.svg/.test(response.url())) sprite.push(response); });
    page.on('console', (message) => { if (/content security policy/i.test(message.text())) refused.push(message.text()); });
    await page.addInitScript((value) => localStorage.setItem('theme', value), theme);

    for (const path of PAGES) {
      await page.goto(path);
      await expect(page.locator('main svg > use').first()).toBeAttached();
      await expect.poll(() => page.evaluate(emptyIcons), { message: path }).toEqual([]);
      await expect(page.locator('header a[aria-label="Discord"] svg')).toHaveCSS('fill', DISCORD);
    }

    expect(refused).toEqual([]);
    expect(sprite.length).toBeGreaterThan(0);
    for (const response of sprite) {
      expect(response.status()).toBeLessThan(400);
      expect(response.url()).toContain('/_next/static/media/');
    }
  });
}

// The home page is the common first visit, so it does not download the icons only /portfolio shows.
test('the home page downloads one sprite, /portfolio that one and the rest', async ({ page }) => {
  const files = async (path) => {
    const names = [];
    const record = (request) => {
      const found = /\/(sprite(?:-more)?)\.[^/]*\.svg/.exec(request.url());
      if (found) names.push(found[1]);
    };
    page.on('request', record);
    await page.goto(path, { waitUntil: 'networkidle' });
    page.off('request', record);
    return names.sort();
  };
  expect(await files('/')).toEqual(['sprite']);
  await page.goto('about:blank');
  expect(await files('/portfolio')).toEqual(['sprite', 'sprite-more']);
});

// A page that shows only a few icons has them inline, or its first visit would download every symbol for them.
test('a page without tool icons does not download the sprite', async ({ page }) => {
  const sprite = [];
  page.on('request', (request) => { if (/sprite[^/]*\.svg/.test(request.url())) sprite.push(request.url()); });
  for (const path of ['/about', '/contact', '/resume', '/privacy-policy']) {
    await page.goto(path, { waitUntil: 'networkidle' });
    await expect(page.locator('header a[aria-label="Discord"] svg path')).toHaveCount(1);
    await expect(page.locator('header a[aria-label="Discord"] svg')).toHaveCSS('fill', DISCORD);
  }
  expect(sprite).toEqual([]);
});

test('the sprites are cached for good', async ({ page, request }) => {
  await page.goto('/portfolio');
  const files = await page.locator('main svg > use').evaluateAll((uses) => [...new Set(uses.map((use) => use.getAttribute('href').split('#')[0]))]);
  expect(files).toHaveLength(2);
  for (const file of files) {
    const response = await request.get(file);
    expect(response.headers()['content-type']).toContain('image/svg+xml');
    expect(response.headers()['cache-control']).toContain('immutable');
  }
});

test('art and photos imported by code are hashed build assets', async ({ page }) => {
  const source = (locator) => locator.first().evaluate((img) => decodeURIComponent(img.getAttribute('src')));
  const hashed = (name, type) => new RegExp(`/_next/static/media/${name}\\.[^/]+\\.${type}`);

  await page.goto('/');
  expect(await source(page.getByAltText('Photo of JC Ashley'))).toMatch(hashed('jc-cutout', 'webp'));
  expect(await source(page.getByAltText('Four photos of JC working shifts in the service industry'))).toMatch(hashed('serviceCollege', 'webp'));

  await page.goto('/portfolio');
  const photos = await page.locator('figcaption img').evaluateAll((images) => images.map((img) => decodeURIComponent(img.getAttribute('src'))));
  expect(photos).toHaveLength(3);
  for (const [index, name] of ['os', 'mo', 'neel'].entries()) expect(photos[index]).toMatch(hashed(name, 'jpg'));
});
