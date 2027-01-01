import { expect, test } from '@playwright/test';
import { COMMENTED_POST, MANY_COMMENTS, RICH_POST } from './fixtures/data.mjs';

// What every page shares: header, footer, menu, contact dialog, entrances, theme and prefetches.
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const PAGES = ['/', '/about', '/portfolio', '/contact', '/resume', '/privacy-policy', '/blogs', `/blogs/${RICH_POST.slug}`];

/** Texts in the page and the footer that a visitor cannot see because they, or something around them, are transparent. */
const hiddenTexts = (page) => page.evaluate(() => {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const hidden = [];
  while (walker.nextNode()) {
    const { parentElement: parent, textContent } = walker.currentNode;
    if (!textContent.trim() || !parent.closest('main, footer') || parent.closest('[aria-hidden="true"], script, style')) continue;
    for (let el = parent; el; el = el.parentElement) {
      if (Number(getComputedStyle(el).opacity) < 0.05) { hidden.push(textContent.trim().slice(0, 40)); break; }
    }
  }
  return hidden;
});

/** Waits until client code runs: the footer clock is filled in on mount. */
const hydrated = (page) => expect(page.getByRole('contentinfo')).toContainText(/\d{1,2}:\d{2}\s?[AP]M/);

/** Scrolls down the page in half screens, each of them drawn: only a drawn frame is seen by an IntersectionObserver. */
const scrollThrough = (page) => page.evaluate(async () => {
  for (let y = 0; y < document.body.scrollHeight; y += window.innerHeight / 2) {
    window.scrollTo({ top: y, behavior: 'instant' });
    // A time alone is not enough: a loaded machine can take longer than that for one frame.
    await new Promise((resolve) => { requestAnimationFrame(() => requestAnimationFrame(resolve)); });
    await new Promise((resolve) => { setTimeout(resolve, 60); });
  }
});

/** Collects the paths of the page data the browser asks for, with the sizes of the answers. */
function watchPageData(page) {
  const seen = [];
  page.on('request', (request) => {
    if (!request.url().includes('_rsc=')) return;
    const entry = { path: new URL(request.url()).pathname.replace(/(\.segments\/.*)?\.rsc$/, ''), bytes: 0 };
    seen.push(entry);
    request.sizes().then(({ responseBodySize }) => { entry.bytes = responseBodySize; }).catch(() => {});
  });
  return seen;
}

/** The scripts the document of `path` names, as text. */
async function firstScripts(request, path) {
  const html = await (await request.get(path)).text();
  const chunks = [...new Set(html.match(/static\/chunks\/[\w.~-]+\.js/g))];
  expect(chunks.length).toBeGreaterThan(3);
  return (await Promise.all(chunks.map(async (chunk) => (await request.get(`/_next/${chunk}`)).text()))).join('\n');
}

test.describe('entrances', () => {
  for (const path of PAGES) {
    test(`no text is hidden in the HTML: ${path}`, async ({ request }) => {
      const html = await (await request.get(path)).text();
      expect(html.match(/style="[^"]*opacity:\s*0(\.0\d*)?[;"]/g) ?? []).toEqual([]);
    });
  }

  test('every section is visible without JavaScript', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    for (const path of PAGES) {
      await page.goto(path);
      await page.waitForTimeout(1200); // the hero's CSS entrance
      expect(await hiddenTexts(page), path).toEqual([]);
    }
    await context.close();
  });

  test('every section shows up a few seconds later when the scripts do not load', async ({ page }) => {
    await page.route('**/_next/static/**/*.js', (route) => route.abort());
    await page.goto('/about');
    await expect.poll(() => hiddenTexts(page), { timeout: 8000 }).toEqual([]);
  });

  test('a section below the fold waits, and comes in once when scrolled to', async ({ page }) => {
    await page.goto('/');
    await hydrated(page);
    expect((await hiddenTexts(page)).length).toBeGreaterThan(10);
    await scrollThrough(page);
    await expect.poll(() => hiddenTexts(page)).toEqual([]);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.waitForTimeout(200);
    expect(await hiddenTexts(page)).toEqual([]);
  });

  test('sections come in on a page reached through a link', async ({ page }) => {
    await page.goto('/contact');
    await hydrated(page);
    await page.evaluate(() => { window.__sameDocument = true; });
    await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'About' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/./);
    await expect(page).toHaveURL(/\/about$/);
    expect(await page.evaluate(() => window.__sameDocument)).toBe(true);
    await expect.poll(async () => (await hiddenTexts(page)).length).toBeGreaterThan(5);
    await scrollThrough(page);
    await expect.poll(() => hiddenTexts(page)).toEqual([]);
  });

  test('reduced motion: everything is there at once and nothing moves', async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: 'reduce' });
    const page = await context.newPage();
    for (const path of ['/about', '/']) {
      await page.goto(path);
      expect(await hiddenTexts(page), path).toEqual([]);
      await hydrated(page);
      await scrollThrough(page);
      const moving = await page.evaluate(() => document.getAnimations()
        .filter((a) => !(a.timeline instanceof window.ScrollTimeline))
        .map((a) => a.animationName ?? 'script')
        .filter((name) => !['pulse', 'spin'].includes(name)));
      expect(moving, path).toEqual([]);
    }
    await context.close();
  });
});

test.describe('theme', () => {
  for (const [name, options, stored, dark] of [
    ['a dark system', { colorScheme: 'dark' }, null, true],
    ['a stored dark choice on a light system', { colorScheme: 'light' }, 'dark', true],
    ['a stored light choice on a dark system', { colorScheme: 'dark' }, 'light', false],
  ]) {
    test(`is right before any script file has loaded: ${name}`, async ({ browser }) => {
      const context = await browser.newContext(options);
      const page = await context.newPage();
      if (stored) await page.addInitScript((value) => localStorage.setItem('theme', value), stored);
      await page.route('**/_next/static/**/*.js', (route) => route.abort());
      await page.goto('/about');
      await expect(page.locator('html')).toHaveClass(dark ? /(^|\s)dark(\s|$)/ : /^(?!.*(^|\s)dark(\s|$))/);
      const colour = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
      expect(colour).toBe(dark ? 'rgb(10, 11, 16)' : 'rgb(247, 246, 242)');
      await context.close();
    });
  }
});

test.describe('links', () => {
  test('stay absolute in the header, also on a subdomain, where / is another page', async ({ request, baseURL }) => {
    test.skip(Boolean(process.env.PLAYWRIGHT_BASE_URL), 'needs a server that takes any Host header');
    for (const headers of [{}, { host: 'about.byjc.dev' }]) {
      const html = await (await request.get('/', { headers })).text();
      const header = html.slice(html.indexOf('<header'), html.indexOf('</header>'));
      const inSite = [...header.matchAll(/href="([^"]+)"/g)].map(([, href]) => href).filter((href) => href.startsWith(baseURL) || href.startsWith('/'));
      expect(inSite).toEqual(['/', '/', '/about', '/blogs', '/portfolio'].map((path) => `${baseURL}${path}`));
    }
  });

  test('/ and /portfolio are fetched only when a visitor points at them; light pages early', async ({ page }) => {
    const seen = watchPageData(page);
    const asked = (path) => seen.filter((entry) => entry.path === path).length;
    await page.goto('/about');
    await hydrated(page);
    await expect.poll(() => asked('/blogs')).toBeGreaterThan(0);
    await scrollThrough(page);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500);
    expect({ home: asked('/') + asked('/index'), portfolio: asked('/portfolio') }).toEqual({ home: 0, portfolio: 0 });
    // Limits with room for another light page: 25 requests and 40 kB. / and /portfolio alone are 90 kB.
    expect(seen.length).toBeLessThanOrEqual(25);
    expect(seen.reduce((sum, { bytes }) => sum + bytes, 0)).toBeLessThan(40_000);

    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'Portfolio' }).hover();
    await expect.poll(() => asked('/portfolio')).toBeGreaterThan(0);
    await page.getByRole('contentinfo').getByRole('link', { name: 'Home', exact: true }).focus();
    await expect.poll(() => asked('/') + asked('/index')).toBeGreaterThan(0);
  });
});

test('the header logo is loaded at once, without a preload that competes with the main image', async ({ request }) => {
  const html = await (await request.get('/about')).text();
  const [logo] = html.slice(html.indexOf('<header')).match(/<img[^>]*>/);
  expect(logo).toContain('profile');
  expect(logo).not.toContain('loading="lazy"');
  const preloads = html.match(/<link[^>]*rel="preload"[^>]*as="image"[^>]*>/g) ?? [];
  expect(preloads.filter((link) => link.includes('profile'))).toEqual([]);
});

test.describe('scroll-driven styles on a post', () => {
  /** Scrolls to `y`; reads the bar's scale, and how far the cover image has moved as a share of its height. */
  const at = (page, y) => page.evaluate(async (top) => {
    window.scrollTo({ top, behavior: 'instant' });
    await new Promise((resolve) => { requestAnimationFrame(() => requestAnimationFrame(resolve)); });
    const matrix = (el) => new DOMMatrix(getComputedStyle(el).transform);
    const media = document.querySelector('.parallax-media');
    const box = media.parentElement.getBoundingClientRect();
    return {
      page: window.scrollY / (document.documentElement.scrollHeight - window.innerHeight),
      bar: matrix(document.querySelector('.scroll-progress')).a,
      // How much of the cover has left through the top of the screen, 0 to 1.
      left: Math.min(1, Math.max(0, -box.top / box.height)),
      moved: matrix(media).f / media.offsetHeight,
    };
  }, y);

  for (const [name, options] of [['desktop', { viewport: { width: 1440, height: 900 } }], ['phone', PHONE]]) {
    test(`the bar follows the page and the cover drifts while it leaves: ${name}`, async ({ browser }) => {
      const context = await browser.newContext(options);
      const page = await context.newPage();
      await page.goto(`/blogs/${COMMENTED_POST.slug}`);
      await hydrated(page);
      // The comments make the page three times as long: a bar drawn just before they arrive shows the short page.
      await expect(page.getByText(MANY_COMMENTS.at(-1).body)).toBeVisible();
      expect(await at(page, 0)).toMatchObject({ bar: 0, moved: 0 });
      for (const y of [300, 500, 1200]) {
        const { page: read, bar, left, moved } = await at(page, y);
        expect(read).toBeGreaterThan(0);
        expect(bar).toBeCloseTo(read, 2);
        // 5% of its height by the time the cover is gone; this also ties `--top` to the real place of the cover.
        expect(left).toBeGreaterThan(0);
        expect(moved).toBeCloseTo(left * 0.05, 3);
      }
      await context.close();
    });
  }

  test('with reduced motion the cover stands still', async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: 'reduce' });
    const page = await context.newPage();
    await page.goto(`/blogs/${COMMENTED_POST.slug}`);
    await hydrated(page);
    // The article arrives in a hidden element that a script shows; the footer can be ready before that.
    await expect(page.locator('.parallax-media')).toBeVisible();
    const { left, moved } = await at(page, 400);
    expect(left).toBeGreaterThan(0);
    expect(moved).toBe(0);
    await context.close();
  });
});

test.describe('menu and contact dialog', () => {
  test('their code is not part of a page', async ({ request }) => {
    const code = await firstScripts(request, '/about');
    const found = ['Hamburger Menu', 'Close menu', 'Close contact dialog'].filter((label) => code.includes(label));
    expect(found).toEqual(['Hamburger Menu']);
  });

  test('the phone menu traps focus, locks scrolling and gives the focus back', async ({ browser }) => {
    const context = await browser.newContext(PHONE);
    const page = await context.newPage();
    await page.goto('/about');
    await hydrated(page);
    const toggle = page.getByRole('button', { name: 'Hamburger Menu' });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.tap();
    const menu = page.getByRole('dialog', { name: 'Site menu' });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('link', { name: 'Home' })).toBeFocused();
    await expect(page.locator('button[aria-label="Hamburger Menu"]')).toHaveAttribute('aria-expanded', 'true');
    await expect(menu.getByRole('link', { name: 'About' })).toHaveAttribute('aria-current', 'page');
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');
    for (let i = 0; i < 12; i += 1) {
      await page.keyboard.press(i % 5 === 4 ? 'Shift+Tab' : 'Tab');
      expect(await menu.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(toggle).toBeFocused();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(menu).toHaveCount(0);
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('');

    await toggle.tap();
    await menu.getByRole('link', { name: 'Blog' }).tap();
    await expect(page).toHaveURL(/\/blogs$/);
    await expect(menu).toHaveCount(0);
    await context.close();
  });

  test('the contact dialog traps focus, locks scrolling and gives the focus back', async ({ page }) => {
    await page.goto('/about');
    await hydrated(page);
    const button = page.getByRole('button', { name: 'Get in touch' });
    await button.click();
    const dialog = page.getByRole('dialog', { name: 'Contact JC' });
    await expect(dialog.getByRole('button', { name: 'Close contact dialog' })).toBeFocused();
    await expect(dialog.getByLabel('Name')).toBeVisible();
    await expect(page.locator('button[aria-label="Get in touch"]')).toHaveAttribute('aria-expanded', 'true');
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');
    for (let i = 0; i < 12; i += 1) {
      await page.keyboard.press('Tab');
      expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(button).toBeFocused();
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('');
  });

  test('the menu button leads to the footer links when the menu does not load, and the next tap tries again', async ({ browser }) => {
    const context = await browser.newContext(PHONE);
    const page = await context.newPage();
    await page.goto('/about');
    await hydrated(page);
    await page.waitForLoadState('networkidle');
    const links = page.getByRole('navigation', { name: 'Footer' });
    await expect(links).not.toBeInViewport();
    await page.route('**/_next/static/**/*.js', (route) => route.abort());
    const toggle = page.getByRole('button', { name: 'Hamburger Menu' });
    await toggle.tap();
    await expect(links).toBeInViewport();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle).toHaveAttribute('aria-busy', 'false');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('');

    await page.unroute('**/_next/static/**/*.js');
    await toggle.tap();
    await expect(page.getByRole('dialog', { name: 'Site menu' })).toBeVisible();
    await context.close();
  });

  test('the contact button leads to the contact page when the dialog does not load', async ({ page }) => {
    await page.goto('/about');
    await hydrated(page);
    await page.waitForLoadState('networkidle');
    await page.route('**/_next/static/**/*.js', (route) => route.abort());
    await page.getByRole('button', { name: 'Get in touch' }).click();
    await expect(page).toHaveURL(/\/contact$/);
  });
});

/**
 * Holds back the script whose text holds `marker`. `asked` resolves when the browser wants it, `end` lets it arrive or
 * fail, and `done` resolves when the browser has the answer.
 */
async function holdScript(page, marker) {
  let asked;
  let end;
  let done;
  const wanted = new Promise((resolve) => { asked = resolve; });
  const verdict = new Promise((resolve) => { end = resolve; });
  const answered = new Promise((resolve) => { done = resolve; });
  await page.route('**/_next/static/**/*.js', async (route) => {
    const response = await route.fetch();
    if (!(await response.text()).includes(marker)) return route.fulfill({ response });
    asked();
    if ((await verdict) === 'arrive') await route.fulfill({ response });
    else await route.abort();
    return done();
  });
  return { asked: wanted, end, done: answered };
}

test.describe('an open that is still loading is dropped when the visitor leaves', () => {
  for (const outcome of ['arrive', 'fail']) {
    test(`contact dialog, and its code then ${outcome}s`, async ({ page }) => {
      await page.goto('/about');
      await hydrated(page);
      await page.waitForLoadState('networkidle');
      const script = await holdScript(page, 'Close contact dialog');
      await page.evaluate(() => { window.__sameDocument = true; });
      const button = page.locator('button[aria-label="Get in touch"]');
      await button.click();
      await script.asked;
      await expect(button).toHaveAttribute('aria-busy', 'true');
      await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'Blog' }).click();
      await expect(page).toHaveURL(/\/blogs$/);
      await expect(button).toHaveAttribute('aria-busy', 'false');
      script.end(outcome);
      await script.done;
      await page.waitForTimeout(1000);
      await expect(page).toHaveURL(/\/blogs$/);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      expect(await page.evaluate(() => [window.__sameDocument, document.body.style.overflow])).toEqual([true, '']);
    });

    test(`phone menu, and its code then ${outcome}s`, async ({ browser }) => {
      const context = await browser.newContext(PHONE);
      const page = await context.newPage();
      await page.goto('/about');
      await hydrated(page);
      await page.waitForLoadState('networkidle');
      const script = await holdScript(page, 'Close menu');
      await page.evaluate(() => { window.__sameDocument = true; });
      const toggle = page.locator('button[aria-label="Hamburger Menu"]');
      await toggle.tap();
      await script.asked;
      await expect(toggle).toHaveAttribute('aria-busy', 'true');
      await page.locator('header a').first().tap();
      await expect(page).toHaveURL(/:\d+\/$/);
      await expect(toggle).toHaveAttribute('aria-busy', 'false');
      script.end(outcome);
      await script.done;
      await page.waitForTimeout(1000);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      expect(await page.evaluate(() => [window.__sameDocument, window.scrollY, document.body.style.overflow])).toEqual([true, 0, '']);
      await context.close();
    });
  }
});

/** Holds back the page data of `path`, prefetches included, until `end` is called. */
async function holdPageData(page, path) {
  let end;
  const released = new Promise((resolve) => { end = resolve; });
  await page.route((url) => url.pathname === path, async (route) => {
    await released;
    await route.continue();
  });
  return { end };
}

test.describe('an open that is still loading is dropped as soon as a link is followed', () => {
  for (const outcome of ['arrive', 'fail']) {
    test(`contact dialog, and its code then ${outcome}s before the next page has arrived`, async ({ page }) => {
      const data = await holdPageData(page, '/blogs');
      await page.goto('/about');
      await hydrated(page);
      const script = await holdScript(page, 'Close contact dialog');
      await page.evaluate(() => { window.__sameDocument = true; });
      const button = page.locator('button[aria-label="Get in touch"]');
      await button.click();
      await script.asked;
      await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'Blog' }).click();
      await expect(page).toHaveURL(/\/about$/);
      script.end(outcome);
      await script.done;
      await page.waitForTimeout(1000);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      data.end();
      await expect(page).toHaveURL(/\/blogs$/);
      await page.waitForTimeout(500);
      await expect(page).toHaveURL(/\/blogs$/);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      expect(await page.evaluate(() => [window.__sameDocument, document.body.style.overflow])).toEqual([true, '']);
    });
  }
});

test('/portfolio hydrates without errors', async ({ page }) => {
  const errors = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/portfolio');
  await hydrated(page);
  // A second slide is only filled in on the client, so both carousels' code has arrived and run.
  for (const name of ['Professional work slideshow', 'Projects slideshow']) {
    await expect(page.getByRole('region', { name }).locator('article').nth(1)).toBeAttached();
  }
  expect(errors).toEqual([]);
});

test('the portfolio carousel works with the arrow keys, the buttons and a swipe', async ({ page }) => {
  await page.goto('/portfolio');
  const carousel = page.getByRole('region', { name: 'Projects slideshow' });
  await expect(carousel).toHaveAttribute('aria-roledescription', 'carousel');
  const slide = carousel.locator('[aria-roledescription="slide"]:not([inert])');
  await expect(slide).toHaveAttribute('aria-label', /^1 of \d+$/);
  await carousel.focus();
  await page.keyboard.press('ArrowRight');
  await expect(slide).toHaveAttribute('aria-label', /^2 of/);
  await expect(slide.getByRole('heading').first()).toBeInViewport({ ratio: 0.9 });
  // The whole slide is announced, not only its title.
  const announced = carousel.locator('[aria-live="polite"]');
  for (const part of ['heading', 'listitem', 'link']) {
    await expect(announced).toContainText(await slide.getByRole(part).last().innerText(), { ignoreCase: true });
  }
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  const last = await slide.getAttribute('aria-label');
  expect(last).toMatch(/^(\d+) of \1$/);
  await expect(slide.getByRole('heading').first()).toBeInViewport({ ratio: 0.9 });
  await carousel.getByRole('button', { name: 'Next slide' }).click();
  await expect(slide).toHaveAttribute('aria-label', /^1 of/);

  const track = carousel.locator(':scope > div').first();
  await track.evaluate((el) => el.scrollTo({ left: el.clientWidth * 2, behavior: 'instant' }));
  await expect(slide).toHaveAttribute('aria-label', /^3 of/);
});

test.describe('the highlights star strip', () => {
  /** Counts the animation frames the page asks for, from before its own code runs. */
  const countFrames = (page) => page.addInitScript(() => {
    window.__asked = 0;
    const request = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) => { window.__asked += 1; return request(callback); };
  });
  const asked = (page) => page.evaluate(() => window.__asked);
  const places = (band) => band.locator('li[data-on]').evaluateAll((items) => items.map((li) => {
    const { x, y } = li.getBoundingClientRect();
    return `${li.textContent} ${x.toFixed(1)} ${y.toFixed(1)}`;
  }));
  const settle = (page) => page.waitForTimeout(250);

  test('the bubbles move, the button really stops them, and nothing is drawn offscreen', async ({ page }) => {
    await countFrames(page);
    await page.goto('/privacy-policy');
    const band = page.getByRole('region', { name: 'Highlights' });
    await expect(band.getByRole('listitem')).toHaveCount(16);
    await expect.poll(() => band.locator('li[data-on]').count()).toBeGreaterThanOrEqual(5);
    const first = await places(band);
    await page.waitForTimeout(500);
    expect(await places(band)).not.toEqual(first);

    const button = band.getByRole('button', { name: 'Pause highlights' });
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await settle(page);
    const still = await places(band);
    const count = await asked(page);
    await page.waitForTimeout(1000);
    expect(await places(band)).toEqual(still);
    expect(await asked(page)).toBe(count);

    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(() => places(band)).not.toEqual(still);

    await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
    await expect(band).not.toBeInViewport();
    await settle(page);
    const away = await asked(page);
    await page.waitForTimeout(1000);
    expect(await asked(page)).toBe(away);
  });

  test('a click pops a bubble and another fact comes in', async ({ page }) => {
    await page.goto('/privacy-policy');
    const band = page.getByRole('region', { name: 'Highlights' });
    await expect.poll(() => band.locator('li[data-on]').count()).toBeGreaterThanOrEqual(5);
    const before = await band.locator('li[data-on]').allTextContents();
    const target = band.locator('li[data-on]').first();
    const text = await target.textContent();
    const box = await target.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(band.locator('li[data-on]', { hasText: text })).toHaveCount(0);
    await expect.poll(async () => (await band.locator('li[data-on]').allTextContents()).filter((fact) => !before.includes(fact)).length)
      .toBeGreaterThan(0);
  });

  test('with reduced motion it is a static list', async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: 'reduce' });
    const page = await context.newPage();
    await countFrames(page);
    await page.goto('/privacy-policy');
    await hydrated(page);
    const band = page.getByRole('region', { name: 'Highlights' });
    await page.waitForTimeout(2500);
    for (const item of await band.getByRole('listitem').all()) await expect(item).toBeInViewport({ ratio: 1 });
    await expect(band.getByRole('button')).toHaveCount(0);
    await expect(band.locator('li[data-on]')).toHaveCount(0);
    const count = await asked(page);
    await page.waitForTimeout(500);
    expect(await asked(page)).toBe(count);
    await context.close();
  });
});
