import { gzipSync } from 'node:zlib';
import { expect, test } from '@playwright/test';

// The orb in the hero: a CSS orb in the HTML, replaced by a WebGL scene when the device and the visitor allow it.
// Time is Playwright's clock, stopped, so the number of frames does not depend on how busy the machine is.
test.use({ launchOptions: { args: ['--enable-unsafe-swiftshader'] } }); // headless has no GPU: draw in software

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const cssOrb = (page) => page.locator('[data-hidden]').first();
// The hero's own: the highlights strip above <main> has a 2D canvas for its stars.
const canvas = (page) => page.locator('main canvas');
const frames = (page) => page.evaluate(() => window.__frames.length);

/**
 * Opens the page with a stopped clock, counts the frames of the scene and passes the wait for an idle moment.
 * Software rendering draws each frame on the processor, slowly enough on a small machine to run a test out of time,
 * and slows the specs running beside it. So the draw calls do nothing until a test looks at the picture
 * (`window.__draw`, see `readLayers`).
 */
async function open(page, { path = '/' } = {}) {
  await page.addInitScript(() => {
    window.__frames = [];
    const { clear, drawArrays, drawElements } = WebGL2RenderingContext.prototype;
    window.__draw = (on) => {
      WebGL2RenderingContext.prototype.drawArrays = on ? drawArrays : () => {};
      WebGL2RenderingContext.prototype.drawElements = on ? drawElements : () => {};
    };
    window.__draw(false);
    WebGL2RenderingContext.prototype.clear = function patched(mask) {
      window.__frames.push(performance.now());
      window.__gl = this;
      return clear.call(this, mask);
    };
    window.__shift = 0;
    new PerformanceObserver((list) => list.getEntries().forEach((entry) => { window.__shift += entry.value; }))
      .observe({ type: 'layout-shift', buffered: true });
  });
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 60_000);
  const response = await page.goto(path);
  await page.waitForLoadState('networkidle');
  // The footer clock is filled in on mount, so from here on the page's own code runs. React needs timers for that.
  await expect(async () => {
    await page.clock.runFor(500);
    await expect(page.getByRole('contentinfo')).toContainText(/\d{1,2}:\d{2}\s?[AP]M/, { timeout: 100 });
  }).toPass();
  await page.clock.runFor(3000);
  return response;
}

/** Lets time pass until the scene has replaced the CSS orb. */
async function waitForScene(page) {
  await expect(async () => {
    await page.clock.runFor(100);
    await expect(cssOrb(page)).toHaveAttribute('data-hidden', 'true', { timeout: 100 });
  }).toPass();
}

async function expectCssOrb(page) {
  await page.clock.runFor(5000);
  await page.waitForLoadState('networkidle');
  await expect(canvas(page)).toHaveCount(0);
  await expect(cssOrb(page)).toHaveAttribute('data-hidden', 'false');
}

/**
 * What each part adds to the next frame, as shares of the canvas: `covered` by anything, the orb's `rim` (more opaque
 * than the glow ever gets), changed by the `halo`. `rimBox` has its middle as shares of the canvas and its size as
 * shares of the canvas height. Read between the draw calls, because the buffer is cleared once it has been shown.
 * Only the one frame that is read is drawn.
 */
const readLayers = (page) => page.evaluate(() => new Promise((resolve) => {
  const gl2 = WebGL2RenderingContext.prototype;
  window.__draw(true);
  const { drawArrays, drawElements } = gl2;
  const read = (gl) => {
    const pixels = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
    gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    return pixels;
  };
  let withOrb;
  gl2.drawElements = function patched(...args) {
    drawElements.apply(this, args);
    withOrb = read(this);
  };
  gl2.drawArrays = function patched(mode, ...rest) {
    drawArrays.call(this, mode, ...rest);
    if (mode !== gl2.POINTS || !withOrb) return;
    const all = read(this);
    window.__draw(false);
    const { drawingBufferWidth: width, drawingBufferHeight: height } = this;
    const total = width * height;
    const count = { covered: 0, rim: 0, halo: 0 };
    let [left, right, bottom, top] = [width, 0, height, 0];
    for (let i = 0; i < total; i += 1) {
      const alpha = i * 4 + 3;
      if (all[alpha] > 0) count.covered += 1;
      if ([0, 1, 2, 3].some((channel) => Math.abs(all[i * 4 + channel] - withOrb[i * 4 + channel]) > 8)) count.halo += 1;
      if (withOrb[alpha] > 180) {
        count.rim += 1;
        const x = i % width;
        const y = Math.floor(i / width);
        [left, right, bottom, top] = [Math.min(left, x), Math.max(right, x), Math.min(bottom, y), Math.max(top, y)];
      }
    }
    resolve({
      covered: count.covered / total,
      rim: count.rim / total,
      halo: count.halo / total,
      rimBox: {
        x: (left + right) / 2 / width,
        y: (bottom + top) / 2 / height,
        width: (right - left) / height,
        height: (top - bottom) / height,
      },
    });
  };
}));

for (const colorScheme of ['light', 'dark']) {
  test(`the scene replaces the CSS orb without a layout shift: ${colorScheme}`, async ({ browser }) => {
    const context = await browser.newContext({ colorScheme });
    const page = await context.newPage();
    await open(page);
    const before = await page.evaluate(() => window.__shift);
    await waitForScene(page);
    await page.clock.runFor(1000);
    expect(await page.evaluate(() => window.__shift)).toBe(before);
    const drawn = readLayers(page);
    await page.clock.runFor(200);
    const { covered, rim, rimBox, halo } = await drawn;
    expect(covered).toBeGreaterThan(0.3);
    // A thin, round rim right of the middle. A missing orb has none; with the far side showing or a wrong index the
    // see-through centre fills up (9% and more of the canvas instead of about 1%).
    expect(rim).toBeGreaterThan(0.004);
    expect(rim).toBeLessThan(0.03);
    for (const size of [rimBox.width, rimBox.height]) {
      expect(size).toBeGreaterThan(0.38);
      expect(size).toBeLessThan(0.56);
    }
    expect(Math.abs(rimBox.x - 0.72)).toBeLessThan(0.05);
    expect(Math.abs(rimBox.y - 0.5)).toBeLessThan(0.05);
    expect(halo).toBeGreaterThan(0.005);
    await context.close();
  });
}

test('the code of the scene comes after the page and stays under 15 kB', async ({ page }) => {
  const scripts = [];
  page.on('response', (response) => { if (response.request().resourceType() === 'script') scripts.push(response); });
  await open(page);
  await waitForScene(page);
  const html = await (await page.request.get('/')).text();
  const chunks = await Promise.all(scripts.map(async (response) => ({ url: response.url(), code: await response.text() })));
  const scene = chunks.filter(({ code }) => code.includes('webglcontextlost'));
  expect(scene.length).toBeGreaterThan(0);
  for (const { url, code } of scene) {
    expect(html).not.toContain(new URL(url).pathname);
    expect(gzipSync(code, { level: 9 }).length).toBeLessThan(15_000);
  }
});

test('the portrait is in the HTML and keeps its alternative text', async ({ request }) => {
  const html = await (await request.get('/')).text();
  expect(html).toMatch(/<img[^>]*alt="Photo of JC Ashley"/);
});

test('reduced motion keeps the CSS orb', async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  await open(page);
  await expectCssOrb(page);
  await context.close();
});

test('data saving keeps the CSS orb', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'connection', { get: () => ({ saveData: true }) });
  });
  await open(page);
  await expectCssOrb(page);
});

test('a browser without WebGL2 keeps the CSS orb', async ({ page }) => {
  await page.addInitScript(() => {
    const { getContext } = HTMLCanvasElement.prototype;
    HTMLCanvasElement.prototype.getContext = function patched(type, ...rest) {
      return type === 'webgl2' ? null : getContext.call(this, type, ...rest);
    };
  });
  await open(page);
  await expectCssOrb(page);
});

test('a phone keeps the CSS orb until the first interaction', async ({ browser }) => {
  const context = await browser.newContext(PHONE);
  const page = await context.newPage();
  await open(page);
  await expectCssOrb(page);
  await page.evaluate(() => window.dispatchEvent(new Event('touchstart')));
  await waitForScene(page);
  await context.close();
});

test('a lost WebGL context brings the CSS orb back', async ({ page }) => {
  await open(page);
  await waitForScene(page);
  await page.evaluate(() => window.__gl.getExtension('WEBGL_lose_context').loseContext());
  await expect(canvas(page)).toHaveCount(0);
  await expect(cssOrb(page)).toHaveAttribute('data-hidden', 'false');
  const stopped = await frames(page);
  await page.clock.runFor(1000);
  expect(await frames(page)).toBe(stopped);
});

test('nothing is drawn while the hero is scrolled away', async ({ page }) => {
  await open(page);
  await waitForScene(page);
  await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
  // The observer reports in real time, with a frame of the page.
  await expect(async () => {
    const before = await frames(page);
    await page.clock.runFor(1000);
    expect(await frames(page)).toBe(before);
  }).toPass();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await expect(async () => {
    const before = await frames(page);
    await page.clock.runFor(500);
    expect(await frames(page)).toBeGreaterThan(before);
  }).toPass();
});

test('nothing is drawn while the tab is hidden', async ({ page }) => {
  await open(page);
  await waitForScene(page);
  const setHidden = (hidden) => page.evaluate((value) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  await setHidden(true);
  const before = await frames(page);
  await page.clock.runFor(1000);
  expect(await frames(page)).toBe(before);
  await setHidden(false);
  await page.clock.runFor(500);
  expect(await frames(page)).toBeGreaterThan(before);
});

test('draws at most 31 frames a second without input, and at full rate again with it', async ({ page }) => {
  await open(page);
  await waitForScene(page);
  await page.clock.runFor(2500);
  let before = await frames(page);
  await page.clock.runFor(4000);
  const idle = ((await frames(page)) - before) / 4;
  expect(idle).toBeGreaterThan(24);
  expect(idle).toBeLessThanOrEqual(31);

  for (const input of [
    () => page.mouse.move(700 + Math.random() * 100, 300),
    () => page.evaluate(() => window.scrollBy({ top: 40, behavior: 'instant' })),
  ]) {
    await input();
    // The event arrives in real time.
    await expect(async () => {
      before = await frames(page);
      await page.clock.runFor(160);
      expect((await frames(page)) - before).toBeGreaterThanOrEqual(9);
    }).toPass();
    await page.clock.runFor(2500);
  }
});

// The 404 page belongs to every route, so its orb must not reach pages that do not show one. This reads the chunks the
// document names: prefetching the home page may load the orb's code later, and that is fine.
test('a page without the orb does not ask for its code', async ({ request }) => {
  const html = await (await request.get('/about')).text();
  const chunks = [...new Set(html.match(/static\/chunks\/[\w.-]+\.js/g))];
  expect(chunks.length).toBeGreaterThan(3);
  const withOrb = await Promise.all(chunks.map(async (chunk) => {
    const response = await request.get(`/_next/${chunk}`);
    expect(response.status()).toBe(200);
    return (await response.text()).includes('WEBGL_lose_context') && chunk;
  }));
  expect(withOrb.filter(Boolean)).toEqual([]);
});

test('the 404 page has the CSS orb in its HTML and the scene later', async ({ page, request }) => {
  const html = await (await request.get('/no-such-page')).text();
  expect(html).toContain('data-hidden="false"');
  const response = await open(page, { path: '/no-such-page' });
  expect(response.status()).toBe(404);
  await waitForScene(page);
});
