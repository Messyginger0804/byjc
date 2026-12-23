// Page weight and rendering metrics in Playwright's Chromium, with an empty browser cache for every visit.
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium, devices } from '@playwright/test';
import { mostCommon } from './probes.mjs';
import { cpuBetween, cpuSnapshot } from './proc.mjs';
import { benchOrigin, resolverRules, summarizeRequests } from './requests.mjs';
import { spreadAll } from './stats.mjs';

export const PROFILES = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  mobile: {
    viewport: { width: 360, height: 800 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    userAgent: devices['Pixel 7'].userAgent,
  },
};
// A slow phone, as CDP takes it: bytes per second, milliseconds, and a CPU slow-down factor.
const SLOW = {
  profile: 'mobile',
  network: { offline: false, latency: 150, downloadThroughput: 1_600_000 / 8, uploadThroughput: 750_000 / 8 },
  cpuRate: 4,
};
const SETTLE_AFTER_LOAD_MS = 2500; // fixed window after `load`: covers idle-time chunks and the late animation work
const IDLE_SECONDS = 10;
const IDLE_SAMPLES = 3;

// Runs in the page before any of its own scripts.
function observe() {
  window.__perf = { lcp: 0, lcpElement: null, cls: 0, longTasks: [] };
  const watch = (type, onEntry) => new PerformanceObserver((list) => list.getEntries().forEach(onEntry)).observe({ type, buffered: true });
  watch('largest-contentful-paint', (entry) => {
    window.__perf.lcp = entry.startTime;
    // An image is named by its URL, text by its first words.
    let what = entry.element?.textContent?.trim().replace(/\s+/g, ' ').slice(0, 40) ?? '';
    if (entry.url) {
      const { pathname, search } = new URL(entry.url, window.location.href);
      what = `${pathname}${search}`;
    }
    window.__perf.lcpElement = `${entry.element?.tagName.toLowerCase() ?? 'removed'} ${what}`.trim();
  });
  watch('layout-shift', (entry) => { if (!entry.hadRecentInput) window.__perf.cls += entry.value; });
  watch('longtask', (entry) => { window.__perf.longTasks.push(entry.duration); });
}

const readVitals = () => ({
  lcpMs: window.__perf.lcp,
  lcpElement: window.__perf.lcpElement,
  cls: window.__perf.cls,
  blockingMs: window.__perf.longTasks.reduce((sum, duration) => sum + Math.max(0, duration - 50), 0),
  longTasks: window.__perf.longTasks.length,
  fcpMs: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null,
  loadMs: performance.getEntriesByType('navigation')[0].loadEventEnd,
});

export async function launchBrowser() {
  return chromium.launch({
    args: [
      // Only the server under test is reachable, so a run never depends on or contacts another host.
      `--host-resolver-rules=${resolverRules()}`,
      // Visitors have WebGL, and the home page loads its 3D bundle only with it; headless needs software GL.
      '--enable-unsafe-swiftshader',
    ],
  });
}

/** A new page of the context with its network traffic recorded. */
async function openPage(context) {
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  const requests = new Map();
  const failed = [];
  await cdp.send('Network.enable');
  await cdp.send('Performance.enable');
  cdp.on('Network.requestWillBeSent', ({ requestId, type, request }) => {
    if (/^https?:/.test(request.url)) requests.set(requestId, { type, url: request.url, headers: request.headers, bytes: 0 });
  });
  cdp.on('Network.loadingFinished', ({ requestId, encodedDataLength }) => {
    if (requests.has(requestId)) requests.get(requestId).bytes = encodedDataLength;
  });
  cdp.on('Network.loadingFailed', ({ requestId, errorText }) => {
    if (requests.has(requestId)) failed.push(`${errorText} ${requests.get(requestId).url}`);
  });
  await page.addInitScript(observe);

  const totals = () => {
    const result = { requests: 0, bytes: 0, byType: {} };
    for (const { type = 'Other', bytes } of requests.values()) {
      result.byType[type] ??= { requests: 0, bytes: 0 };
      result.byType[type].requests += 1;
      result.byType[type].bytes += bytes;
      result.requests += 1;
      result.bytes += bytes;
    }
    return { ...result, ...summarizeRequests([...requests.values()]) };
  };
  const metrics = async () => {
    const { metrics: values } = await cdp.send('Performance.getMetrics');
    return (name) => values.find((entry) => entry.name === name)?.value ?? 0;
  };
  const load = async (url, timeout) => {
    await page.goto(url, { waitUntil: 'load', timeout });
    await sleep(SETTLE_AFTER_LOAD_MS);
  };
  return { page, cdp, requests, failed, totals, metrics, load };
}

async function withContext(browser, profile, work) {
  const context = await browser.newContext(PROFILES[profile]);
  try {
    return await work(context);
  } finally {
    await context.close();
  }
}

async function visit(browser, { url, profile, scroll, repeat, serverPid }) {
  return withContext(browser, profile, async (context) => {
    const tab = await openPage(context);
    const serverCpuBefore = cpuSnapshot(serverPid);
    await tab.load(url);
    const transfer = tab.totals();
    const metric = await tab.metrics();
    const vitals = await tab.page.evaluate(readVitals);
    await tab.cdp.send('HeapProfiler.collectGarbage');
    const heap = (await tab.metrics())('JSHeapUsedSize');
    const result = {
      ...transfer,
      ...vitals,
      scriptMs: metric('ScriptDuration') * 1000,
      layoutMs: metric('LayoutDuration') * 1000,
      styleMs: metric('RecalcStyleDuration') * 1000,
      mainThreadMs: metric('TaskDuration') * 1000,
      heapMb: heap / 1048576,
      domNodes: metric('Nodes'),
    };
    if (scroll) {
      await tab.page.evaluate(async () => {
        for (let y = 0; y < document.documentElement.scrollHeight; y += window.innerHeight / 2) {
          window.scrollTo({ top: y, behavior: 'instant' });
          await new Promise((resolve) => { setTimeout(resolve, 60); });
        }
      });
      await sleep(1000);
      const scrolled = tab.totals();
      result.scrolled = {
        requests: scrolled.requests, bytes: scrolled.bytes, prefetch: scrolled.prefetch, api: scrolled.api, prefetched: scrolled.prefetched,
      };
      result.largest = [...tab.requests.values()].sort((a, b) => b.bytes - a.bytes).slice(0, 12)
        .map(({ type, url: from, bytes }) => ({ type, url: from.replace(/^https?:\/\/[^/]+/, ''), bytes }));
    }
    result.serverCpuMs = cpuBetween(serverCpuBefore, cpuSnapshot(serverPid));
    result.failed = tab.failed;
    if (repeat) {
      // A second tab of the same context has the first visit's browser cache.
      await tab.page.close();
      const second = await openPage(context);
      await second.load(url);
      const { requests, bytes } = second.totals();
      const { fcpMs, lcpMs, loadMs } = await second.page.evaluate(readVitals);
      result.repeat = { requests, bytes, fcpMs, lcpMs, loadMs };
      result.failed = [...tab.failed, ...second.failed];
    }
    return result;
  });
}

/** Main-thread and script time of a loaded page that nobody touches. */
async function idle(browser, { url, profile }) {
  return withContext(browser, profile, async (context) => {
    const tab = await openPage(context);
    await tab.load(url);
    const before = await tab.metrics();
    await sleep(IDLE_SECONDS * 1000);
    const after = await tab.metrics();
    const used = (name) => (after(name) - before(name)) * 1000;
    return { mainThreadMs: used('TaskDuration'), scriptMs: used('ScriptDuration') };
  });
}

/**
 * The first visit fills the server's image cache and scrolls to the end; its bytes after scrolling and the
 * server CPU it cost are kept as `firstVisit`. The `runs` visits after it give the medians, each followed by
 * a repeat visit that keeps the browser cache. With `measureIdle`, the idle page is sampled too.
 */
export async function measurePage(browser, { port, path, profile, runs, serverPid, measureIdle = false }) {
  const url = `${benchOrigin(port)}${path}`;
  const first = await visit(browser, { url, profile, scroll: true, serverPid });
  const results = [];
  for (let run = 0; run < runs; run += 1) results.push(await visit(browser, { url, profile, repeat: true, serverPid }));
  const failed = [...new Set([first, ...results].flatMap((result) => result.failed))];
  const lcpElement = mostCommon(results.map((result) => result.lcpElement));
  results.forEach((result) => {
    delete result.failed;
    delete result.lcpElement;
  });
  const idleSamples = [];
  if (measureIdle) {
    for (let sample = 0; sample < Math.min(IDLE_SAMPLES, runs); sample += 1) idleSamples.push(await idle(browser, { url, profile }));
  }
  return {
    ...spreadAll(results),
    lcpElement,
    ...(idleSamples.length ? { idle: { seconds: IDLE_SECONDS, ...spreadAll(idleSamples) } } : {}),
    firstVisit: { serverCpuMs: first.serverCpuMs, scrolled: first.scrolled, largest: first.largest },
    failedRequests: failed,
  };
}

/** First paint, largest paint and blocking time on a slow phone. */
export async function measureSlowPage(browser, { port, path, runs }) {
  const url = `${benchOrigin(port)}${path}`;
  const results = [];
  for (let run = 0; run < runs; run += 1) {
    results.push(await withContext(browser, SLOW.profile, async (context) => {
      const tab = await openPage(context);
      await tab.cdp.send('Network.emulateNetworkConditions', SLOW.network);
      await tab.cdp.send('Emulation.setCPUThrottlingRate', { rate: SLOW.cpuRate });
      await tab.load(url, 90_000);
      const { fcpMs, lcpMs, blockingMs, loadMs } = await tab.page.evaluate(readVitals);
      const { requests, bytes } = tab.totals();
      return { fcpMs, lcpMs, blockingMs, loadMs, requests, bytes };
    }));
  }
  return spreadAll(results);
}

// Runs in the page: clicks a link and waits for the target's own heading to be visible. The click comes with no
// hover before it, so the navigation gets only what was prefetched while the page was idle.
function clickToHeading({ area, to, toPrefix }) {
  const visible = (element) => {
    if (!element.getClientRects().length) return false;
    for (let node = element; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.visibility === 'hidden' || Number(style.opacity) < 0.1) return false;
    }
    return true;
  };
  const wanted = (pathname) => (toPrefix ? pathname.startsWith(toPrefix) : pathname === to);
  const link = [...document.querySelectorAll(`${area} a[href]`)].find((anchor) => wanted(new URL(anchor.href).pathname) && visible(anchor));
  if (!link) return { error: 'no such link' };
  const headings = new Map([...document.querySelectorAll('h1')].map((heading) => [heading, heading.textContent]));
  const start = performance.now();
  link.click();
  return new Promise((resolve) => {
    const check = () => {
      const arrived = wanted(window.location.pathname) && [...document.querySelectorAll('h1')]
        .some((heading) => heading.textContent.trim() && headings.get(heading) !== heading.textContent && visible(heading));
      if (arrived) resolve({ ms: performance.now() - start });
      else if (performance.now() - start > 15_000) resolve({ error: 'no new heading within 15 s' });
      else requestAnimationFrame(check);
    };
    requestAnimationFrame(check);
  });
}

export async function measureClick(browser, { port, click, runs }) {
  const results = [];
  for (let run = 0; run < runs; run += 1) {
    results.push(await withContext(browser, 'desktop', async (context) => {
      const tab = await openPage(context);
      await tab.load(`${benchOrigin(port)}${click.from}`);
      try {
        return await tab.page.evaluate(clickToHeading, click);
      } catch (error) {
        // The page was thrown away: the link loaded a document instead of navigating in the client.
        return { error: `full page load (${error.message.split('\n')[0]})` };
      }
    }));
  }
  const error = results.find((result) => result.error)?.error;
  return { ms: spreadAll(results.filter((result) => !result.error))?.ms ?? null, ...(error ? { error } : {}) };
}
