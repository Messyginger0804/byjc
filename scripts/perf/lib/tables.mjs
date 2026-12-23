// Turns one or two result files into Markdown. One file: absolute numbers. Two files: before, after and ratios.
import { compareValues } from './stats.mjs';

const KB = 1024;
const MB = 1048576;
// 2: the browser visits the site's own origin, so page weights include the prefetches of the header links.
const SCHEMA_VERSIONS = [1, 2];
const median = (value) => (value !== null && typeof value === 'object' ? value.median : value);

const ROUTE_TABLES = [
  { title: 'Server CPU per request, concurrency 32, adjusted for machine load (ms)', pick: (r) => r.c32?.adjustedCpuMsPerRequest, spread: true },
  { title: 'Server CPU per request, concurrency 1, adjusted for machine load (ms)', pick: (r) => r.c1?.adjustedCpuMsPerRequest, spread: true },
  { title: 'Server CPU per request, concurrency 32, as measured (ms)', pick: (r) => r.c32?.cpuMsPerRequest, spread: true },
  { title: 'Server CPU per request, concurrency 1, as measured (ms)', pick: (r) => r.c1?.cpuMsPerRequest, spread: true },
  { title: 'Requests per second, concurrency 32', pick: (r) => r.c32?.rps, digits: 0, higherIsBetter: true, spread: true },
  { title: 'Latency p50, concurrency 1 (ms)', pick: (r) => r.c1?.p50Ms, spread: true },
  { title: 'Latency p50, concurrency 32 (ms)', pick: (r) => r.c32?.p50Ms, spread: true },
  { title: 'Latency p90, concurrency 32 (ms)', pick: (r) => r.c32?.p90Ms },
  { title: 'Latency p99, concurrency 32 (ms)', pick: (r) => r.c32?.p99Ms },
  { title: 'Latency maximum, concurrency 32 (ms)', pick: (r) => r.c32?.maxMs },
  { title: 'Failed requests, concurrency 32', pick: (r) => r.c32?.errors, digits: 0 },
  { title: 'First request after a start, latency (ms)', pick: (r) => r.cold?.latencyMs, digits: 1, spread: true },
  { title: 'First request after a start, server CPU, adjusted (ms)', pick: (r) => r.cold?.adjustedCpuMs, digits: 1, spread: true },
  { title: 'First request after a start, SQL statements', pick: (r) => r.cold?.statements, digits: 0 },
  { title: 'First request after a start, bytes from the database', pick: (r) => r.cold?.dbBytes, digits: 0 },
  { title: 'Expired prerendered page: server CPU of the visit that renews it, adjusted (ms)', pick: (r) => r.stale?.adjustedCpuMs, digits: 1, spread: true },
  { title: 'Expired prerendered page: SQL statements of that visit', pick: (r) => r.stale?.statements, digits: 0 },
  { title: 'SQL statements per request, steady state', pick: (r) => r.c32?.statementsPerRequest },
  { title: 'Database time per request, steady state (ms)', pick: (r) => r.c32?.dbMsPerRequest },
  { title: 'Bytes from the database per request, steady state', pick: (r) => r.c32?.dbBytesPerRequest, digits: 0 },
  { title: 'Response size on the wire (bytes)', pick: (r) => r.c1?.wireBytes, digits: 0 },
  { title: 'Document, compressed locally with brotli (bytes)', pick: (r) => r.document?.brotliBytes, digits: 0 },
  { title: 'Posting a comment: server CPU, adjusted (ms)', pick: (r) => r.rerender?.comment.adjustedCpuMs, digits: 1, spread: true },
  { title: 'Posting a comment: SQL statements', pick: (r) => r.rerender?.comment.statements, digits: 0 },
  { title: 'The post right after a comment: server CPU, adjusted (ms)', pick: (r) => r.rerender?.page.adjustedCpuMs, digits: 1, spread: true },
  { title: 'The post right after a comment: SQL statements', pick: (r) => r.rerender?.page.statements, digits: 0 },
  { title: 'Server memory after warm-up, idle (MB)', pick: (r) => r.memory?.warmIdleRssMb, digits: 0 },
  { title: 'Server memory after load (MB)', pick: (r) => r.memory?.afterLoadRssMb, digits: 0 },
  { title: 'Server memory, peak (MB)', pick: (r) => r.memory?.peakRssMb, digits: 0, spread: true },
];

const PAGE_TABLES = [
  { title: 'requests', pick: (p) => p.requests, digits: 0 },
  { title: 'transferred (KB)', pick: (p) => p.bytes, scale: KB, digits: 1 },
  ...['Script', 'Image', 'Font', 'Stylesheet', 'Document', 'Fetch'].map((type) => (
    { title: `${type.toLowerCase()} transferred (KB)`, pick: (p) => p.byType?.[type]?.bytes, scale: KB, digits: 1 })),
  { title: 'transferred after scrolling to the end (KB)', pick: (p) => p.firstVisit?.scrolled?.bytes, scale: KB, digits: 1 },
  { title: 'prefetch requests at load', pick: (p) => p.prefetch?.requests, digits: 0 },
  { title: 'prefetched at load (KB)', pick: (p) => p.prefetch?.bytes, scale: KB, digits: 1 },
  { title: 'prefetch requests after scrolling to the end', pick: (p) => p.firstVisit?.scrolled?.prefetch?.requests, digits: 0 },
  { title: 'prefetched after scrolling to the end (KB)', pick: (p) => p.firstVisit?.scrolled?.prefetch?.bytes, scale: KB, digits: 1 },
  { title: 'API requests at load', pick: (p) => p.api?.requests, digits: 0 },
  { title: 'API bytes at load (KB)', pick: (p) => p.api?.bytes, scale: KB, digits: 1 },
  { title: 'repeat visit: requests', pick: (p) => p.repeat?.requests, digits: 0 },
  { title: 'repeat visit: transferred (KB)', pick: (p) => p.repeat?.bytes, scale: KB, digits: 1 },
  { title: 'repeat visit: LCP (ms)', pick: (p) => p.repeat?.lcpMs, digits: 0, spread: true },
  { title: 'main-thread time in 10 idle seconds (ms)', pick: (p) => p.idle?.mainThreadMs, digits: 0, spread: true },
  { title: 'LCP (ms)', pick: (p) => p.lcpMs, digits: 0, spread: true },
  { title: 'CLS', pick: (p) => p.cls },
  { title: 'long-task blocking time (ms)', pick: (p) => p.blockingMs, digits: 0, spread: true },
  { title: 'script time (ms)', pick: (p) => p.scriptMs, digits: 0, spread: true },
  { title: 'main-thread time (ms)', pick: (p) => p.mainThreadMs, digits: 0, spread: true },
  { title: 'JS heap (MB)', pick: (p) => p.heapMb, digits: 2 },
  { title: 'server CPU of one visit, image cache warm (ms)', pick: (p) => p.serverCpuMs, digits: 0, spread: true },
  { title: 'server CPU of the first visit, image cache cold, scrolled (ms)', pick: (p) => p.firstVisit?.serverCpuMs, digits: 0 },
];

const PROJECT_ROWS = [
  { name: 'Tracked files', pick: (d) => d.repository?.tracked.files, digits: 0 },
  { name: 'Tracked files (MB)', pick: (d) => d.repository?.tracked.bytes, scale: MB, digits: 2 },
  { name: 'Tracked public/ (MB)', pick: (d) => d.repository?.public.bytes, scale: MB, digits: 2 },
  { name: 'Tracked src/ (MB)', pick: (d) => d.repository?.src.bytes, scale: MB, digits: 2 },
  { name: 'Standalone build (MB)', pick: (d) => d.sizes?.standalone.bytes, scale: MB, digits: 1 },
  { name: 'Standalone node_modules (MB)', pick: (d) => d.sizes?.standalone.nodeModulesBytes, scale: MB, digits: 1 },
  { name: '.next/static (MB)', pick: (d) => d.sizes?.static.bytes, scale: MB, digits: 2 },
  { name: 'All client JS, raw (KB)', pick: (d) => d.sizes?.static.assets.js?.raw, scale: KB, digits: 1 },
  { name: 'All client JS, gzip (KB)', pick: (d) => d.sizes?.static.assets.js?.gzip, scale: KB, digits: 1 },
  { name: 'All client JS, brotli (KB)', pick: (d) => d.sizes?.static.assets.js?.brotli, scale: KB, digits: 1 },
  { name: 'All CSS, brotli (KB)', pick: (d) => d.sizes?.static.assets.css?.brotli, scale: KB, digits: 1 },
  { name: 'Cold build, wall time (s)', pick: (d) => d.build?.cold.wallMs, scale: 1000, digits: 2, spread: true },
  { name: 'Cold build, CPU time (s)', pick: (d) => d.build?.cold.cpuMs, scale: 1000, digits: 1, spread: true },
  { name: 'Cold build, largest process RSS (MB)', pick: (d) => d.build?.cold.largestProcessRssMb, digits: 0, spread: true },
  { name: 'Cold build, process tree RSS (MB)', pick: (d) => d.build?.cold.treePeakRssMb, digits: 0, spread: true },
  { name: 'Warm build, wall time (s)', pick: (d) => d.build?.warm.wallMs, scale: 1000, digits: 2, spread: true },
  { name: 'Lint, wall time (s)', pick: (d) => d.checks?.lint.wallMs, scale: 1000, digits: 2, spread: true },
  { name: 'Unit tests, wall time (s)', pick: (d) => d.checks?.test.wallMs, scale: 1000, digits: 2, spread: true },
  { name: 'Probe round, CPU (ms); higher means a busier machine', pick: (d) => d.probeMs, digits: 1, spread: true },
  { name: 'Server start to listening (ms)', pick: (d) => d.server?.startMs, digits: 0, spread: true },
  { name: 'Server start, CPU (ms)', pick: (d) => d.server?.startupCpuMs, digits: 0, spread: true },
  { name: 'Server memory before any request (MB)', pick: (d) => d.server?.idleRssMb, digits: 1, spread: true },
  { name: 'Post sweep: CPU per uncached post render, warm server, adjusted (ms)', pick: (d) => d.postSweep?.adjustedCpuMsPerPost, digits: 1, spread: true },
  { name: 'Post sweep: SQL statements per post', pick: (d) => d.postSweep?.statementsPerPost },
  { name: 'Post sweep: bytes from the database per post', pick: (d) => d.postSweep?.dbBytesPerPost, digits: 0 },
];

const SLOW_TABLES = [
  { title: 'FCP (ms)', pick: (p) => p.fcpMs, digits: 0, spread: true },
  { title: 'LCP (ms)', pick: (p) => p.lcpMs, digits: 0, spread: true },
  { title: 'long-task blocking time (ms)', pick: (p) => p.blockingMs, digits: 0, spread: true },
];

const HEADER_COLUMNS = ['status', 'cache-control', 'x-nextjs-cache', 'content-encoding', 'content-length'];

function format(value, { scale = 1, digits = 3 } = {}) {
  const number = median(value);
  return Number.isFinite(number) ? String(Number((number / scale).toFixed(digits))) : 'n/a';
}

function formatSpread(value, options) {
  const text = format(value, options);
  if (!options.spread || value === null || typeof value !== 'object') return text;
  return `${text} (${format(value.min, options)} to ${format(value.max, options)})`;
}

/** Results of different schema versions measure different things under one name. */
export function assertComparable(results) {
  const versions = [...new Set(results.map((result) => result.schemaVersion))];
  if (versions.length !== 1 || !SCHEMA_VERSIONS.includes(versions[0])) {
    throw new Error(`Cannot compare schema version ${versions.join(' with ')}: `
      + `all files need one and the same version (${SCHEMA_VERSIONS.join(' or ')}).`);
  }
}

/** The two ratio cells for one value. */
export function ratioCells(before, after, higherIsBetter = false) {
  const { timesBetter, percentReduction } = compareValues(median(before), median(after), higherIsBetter);
  return [
    timesBetter === null ? 'n/a' : timesBetter === Infinity ? 'to zero' : `${timesBetter.toFixed(2)}x`,
    percentReduction === null ? 'n/a' : `${percentReduction.toFixed(1)}%`,
  ];
}

function table(header, rows) {
  const line = (cells) => `| ${cells.join(' | ')} |`;
  return [line(header), line(header.map((_, index) => (index ? '---:' : '---'))), ...rows.map(line)].join('\n');
}

function metricRow(name, before, after, options, comparing) {
  if (!comparing) return [name, formatSpread(before, options)];
  return [name, formatSpread(before, options), formatSpread(after, options), ...ratioCells(before, after, options.higherIsBetter)];
}

function section(title, names, pickBefore, pickAfter, options, comparing, firstColumn) {
  const rows = names
    .map((name) => [name, pickBefore(name) ?? null, comparing ? pickAfter(name) ?? null : null])
    .filter(([, before, after]) => before !== null || after !== null)
    .map(([name, before, after]) => metricRow(name, before, after, options, comparing));
  if (!rows.length) return '';
  const header = comparing
    ? [firstColumn, 'Before', 'After', options.higherIsBetter ? 'Times higher' : 'Times lower', 'Reduction']
    : [firstColumn, 'Value'];
  return `### ${title}\n\n${table(header, rows)}\n`;
}

const keysOf = (...objects) => [...new Set(objects.flatMap((object) => Object.keys(object ?? {})))];

export function renderReport(before, after = null) {
  const comparing = after !== null;
  const describe = (data) => `${data.label} (commit ${data.environment.commit.slice(0, 9)}, ${data.startedAt}, `
    + `load average ${data.environment.loadAverageAtStart.map((value) => value.toFixed(1)).join(' / ')} at the start)`;
  const parts = [
    comparing ? `# ${before.label} compared with ${after.label}` : `# ${before.label}`,
    comparing ? `Before: ${describe(before)}\n\nAfter: ${describe(after)}` : describe(before),
    'Values are medians; brackets hold the lowest and highest repeat. A change inside the brackets is noise. '
      + 'Two runs of the same build have differed by up to 15% in CPU per request, so a smaller change there is noise too.',
  ];
  const warnings = [before, after].flatMap((data) => data?.warnings ?? []);
  const [probeBefore, probeAfter] = [median(before.probeMs), median(after?.probeMs)];
  if (Math.abs(probeAfter / probeBefore - 1) > 0.05) {
    warnings.push(`The probe cost ${probeBefore} ms before and ${probeAfter} ms after, so the machine was not equally busy. `
      + 'CPU and latency ratios are unreliable; measure both builds back to back (see --build-root in the README).');
  }
  if (warnings.length) parts.push(`Warnings:\n\n${warnings.map((warning) => `- ${warning}`).join('\n')}`);

  parts.push('## Project, build and server start');
  const projectRows = PROJECT_ROWS
    .map((row) => [row, row.pick(before) ?? null, comparing ? row.pick(after) ?? null : null])
    .filter(([, a, b]) => a !== null || b !== null)
    .map(([row, a, b]) => metricRow(row.name, a, b, row, comparing));
  parts.push(table(comparing ? ['Metric', 'Before', 'After', 'Times lower', 'Reduction'] : ['Metric', 'Value'], projectRows));
  parts.push(section('First-load JavaScript per route, brotli (KB)', keysOf(before.sizes?.firstLoadJs, after?.sizes?.firstLoadJs),
    (name) => before.sizes?.firstLoadJs?.[name]?.brotli, (name) => after?.sizes?.firstLoadJs?.[name]?.brotli,
    { scale: KB, digits: 1 }, comparing, 'Route'));

  const routes = keysOf(before.routes, after?.routes);
  if (routes.length) {
    parts.push('## Routes');
    for (const definition of ROUTE_TABLES) {
      parts.push(section(definition.title, routes,
        (name) => before.routes?.[name] && definition.pick(before.routes[name]),
        (name) => after?.routes?.[name] && definition.pick(after.routes[name]), definition, comparing, 'Route'));
    }
    for (const data of [before, after].filter((entry) => entry?.routes)) {
      parts.push(`### Response headers, steady state: ${data.label}\n\n${table(['Route', ...HEADER_COLUMNS], Object.entries(data.routes)
        .map(([name, route]) => [name, ...HEADER_COLUMNS.map((header) => String(route.headers.warm[header] ?? '-'))]))}\n`);
    }
  }

  for (const profile of keysOf(before.browser?.profiles, after?.browser?.profiles)) {
    parts.push(`## Browser, ${profile}`);
    const [a, b] = [before.browser?.profiles?.[profile], after?.browser?.profiles?.[profile]];
    for (const definition of PAGE_TABLES) {
      parts.push(section(`${profile}: ${definition.title}`, keysOf(a, b),
        (name) => a?.[name] && definition.pick(a[name]), (name) => b?.[name] && definition.pick(b[name]), definition, comparing, 'Page'));
    }
    parts.push(`### ${profile}: LCP element\n\n${table(['Page', ...(comparing ? ['Before', 'After'] : ['Value'])], keysOf(a, b)
      .map((name) => [name, ...(comparing ? [a, b] : [a]).map((pages) => String(pages?.[name]?.lcpElement ?? '-').replaceAll('|', '/'))]))}`);
  }

  const [slowBefore, slowAfter] = [before.browser?.slow, after?.browser?.slow];
  if (slowBefore || slowAfter) {
    parts.push('## Browser, slow phone (1.6 Mbit/s, 150 ms round trip, CPU four times slower)');
    for (const definition of SLOW_TABLES) {
      parts.push(section(`slow: ${definition.title}`, keysOf(slowBefore, slowAfter),
        (name) => slowBefore?.[name] && definition.pick(slowBefore[name]),
        (name) => slowAfter?.[name] && definition.pick(slowAfter[name]), definition, comparing, 'Page'));
    }
  }
  const [clicksBefore, clicksAfter] = [before.browser?.clicks, after?.browser?.clicks];
  parts.push(section('Click to heading (ms)', keysOf(clicksBefore, clicksAfter),
    (name) => clicksBefore?.[name]?.ms, (name) => clicksAfter?.[name]?.ms, { digits: 0, spread: true }, comparing, 'Click'));

  for (const data of [before, after].filter((entry) => entry?.schedule)) {
    parts.push(`## Scheduled post: ${data.label}\n\n${table(
      ['Path', 's-maxage', 'Seconds left', 'Outlives publish time', 'Listed early', 'Live afterwards'],
      Object.entries(data.schedule.paths).map(([path, verdict]) => [path, String(verdict.sharedMaxAge ?? '-'),
        String(Math.round(verdict.secondsLeft)), verdict.outlivesPublishTime ? 'yes' : 'no',
        verdict.listedEarly ? 'yes' : 'no', verdict.live ? 'yes' : 'no']),
    )}`);
  }
  for (const data of [before, after].filter((entry) => entry?.skippedRoutes?.length)) {
    parts.push(`Routes the build of ${data.label} does not have: ${data.skippedRoutes.join(', ')}`);
  }
  return `${parts.filter(Boolean).join('\n\n').replace(/\n{3,}/g, '\n\n')}\n`;
}
