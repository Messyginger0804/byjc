import {
  appendFile,
  copyFile,
  lstat,
  mkdir,
  readFile,
  readdir,
} from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const REPORT_NAME = /^lhr-(\d+)-(\d+)\.json$/;
const SAFE_PREFIX = (prefix) => (
  typeof prefix === 'string' &&
  prefix.length > 0 &&
  prefix !== '.' &&
  prefix !== '..' &&
  !prefix.includes('/') &&
  !prefix.includes('\\') &&
  !prefix.includes('\0') &&
  path.basename(prefix) === prefix
);
const BYPASS = /x-vercel-protection-bypass/i;
const ORIGIN = 'https://www.byjc.dev';

const warn = (message) => console.warn(`Lighthouse trace diagnostic skipped: ${message}`);

const safeRegularFile = async (file) => {
  const stat = await lstat(file);
  return stat.isFile() && stat.size > 0;
};

const assertSafeReport = (reportText, report, name) => {
  if (BYPASS.test(reportText)) throw new Error('unsafe Lighthouse report');
  const headers = report.configSettings?.extraHeaders;
  if (headers !== undefined && headers !== null &&
      (typeof headers !== 'object' || Object.getPrototypeOf(headers) !== Object.prototype ||
       Object.keys(headers).length > 0)) {
    throw new Error('Lighthouse report has extra headers');
  }
  let pathname;
  for (const field of ['requestedUrl', 'finalDisplayedUrl']) {
    if (typeof report[field] !== 'string') throw new Error('Lighthouse report has an unsafe URL');
    let url;
    try { url = new URL(report[field]); } catch { throw new Error('Lighthouse report has an unsafe URL'); }
    if (url.origin !== ORIGIN || url.username || url.password || url.search || url.hash) {
      throw new Error('Lighthouse report has an unsafe URL');
    }
    if (field === 'finalDisplayedUrl') pathname = url.pathname;
  }
  if (typeof report.fetchTime !== 'string' || !Number.isFinite(Date.parse(report.fetchTime))) {
    throw new Error(`Lighthouse report has an invalid timestamp: ${name}`);
  }
  return { pathname, tbt: report.audits?.['total-blocking-time']?.numericValue };
};

export async function selectTraces({ root, outputDir, getLhrFilenamePrefix }) {
  if (typeof getLhrFilenamePrefix !== 'function') throw new Error('Lighthouse filename helper unavailable');
  const reportsDir = path.join(root, '.lighthouseci');
  const reportsStat = await lstat(reportsDir);
  if (!reportsStat.isDirectory() || reportsStat.isSymbolicLink()) throw new Error('Lighthouse results directory is unsafe');
  const reports = (await readdir(reportsDir, { withFileTypes: true }))
    .filter((entry) => REPORT_NAME.test(entry.name))
    .sort((a, b) => a.name.localeCompare(b.name));
  if (!reports.length) throw new Error('no Lighthouse reports found');

  await mkdir(outputDir, { recursive: true, mode: 0o700 });
  const outputStat = await lstat(outputDir);
  if (!outputStat.isDirectory() || outputStat.isSymbolicLink()) throw new Error('trace output directory is unsafe');
  if ((await readdir(outputDir)).length) throw new Error('trace output directory is not empty');

  const samples = [];
  const byPrefix = new Map();
  for (const reportEntry of reports) {
    const reportPath = path.join(reportsDir, reportEntry.name);
    if (!(await safeRegularFile(reportPath))) {
      warn('a Lighthouse report was missing, empty or not a regular file');
      continue;
    }
    const reportText = await readFile(reportPath, 'utf8');
    const report = JSON.parse(reportText);
    const { pathname, tbt } = assertSafeReport(reportText, report, reportEntry.name);
    const prefix = await getLhrFilenamePrefix(report);
    if (!SAFE_PREFIX(prefix)) {
      throw new Error('a Lighthouse report had no safe filename prefix');
    }
    const sample = { reportName: reportEntry.name, pathname, prefix, tbt: undefined };
    const prior = byPrefix.get(prefix);
    if (prior) {
      prior.ambiguous = true;
      sample.ambiguous = true;
      warn(`ambiguous Lighthouse filename prefix: ${prefix}`);
    } else {
      byPrefix.set(prefix, sample);
    }
    if (!Number.isFinite(tbt)) {
      warn(`malformed TBT metric in ${reportEntry.name}`);
      continue;
    }
    sample.tbt = tbt;
  }

  const matches = [];
  for (const sample of byPrefix.values()) {
    if (sample.ambiguous || sample.tbt === undefined || sample.tbt <= 600) continue;
    const source = path.join(root, `${sample.prefix}-0.trace.json`);
    let stat;
    try { stat = await lstat(source); } catch { warn(`selected Lighthouse trace missing for ${sample.prefix}`); continue; }
    if (!stat.isFile() || stat.size <= 0) { warn(`selected Lighthouse trace empty or not a regular file for ${sample.prefix}`); continue; }
    const traceText = await readFile(source, 'utf8');
    if (BYPASS.test(traceText)) {
      warn(`selected Lighthouse trace contained the deployment-protection marker for ${sample.prefix}`);
      continue;
    }
    matches.push({ ...sample, source });
  }

  for (const sample of matches) {
    const destination = path.join(outputDir, `${sample.reportName.slice(0, -5)}.trace.json`);
    await copyFile(sample.source, destination);
    console.log(`Lighthouse TBT spike selected (${Math.round(sample.tbt)} ms), matching stem: ${sample.prefix}, public path: ${sample.pathname}`);
  }
  if (!matches.length) console.log('No Lighthouse TBT spike above 600 ms; no trace artifact selected.');
  return matches.length;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = new Map();
  for (let i = 2; i < process.argv.length; i += 2) args.set(process.argv[i], process.argv[i + 1]);
  try {
    const root = path.resolve(args.get('--root') ?? process.cwd());
    const outputDir = path.resolve(args.get('--output-dir') ?? '');
    if (!args.get('--output-dir')) throw new Error('output directory is required');
    const helperPath = path.join(root, 'tools/lighthouse/node_modules/lighthouse/report/generator/file-namer.js');
    const { getLhrFilenamePrefix } = await import(pathToFileURL(helperPath).href);
    const selected = await selectTraces({ root, outputDir, getLhrFilenamePrefix });
    if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `selected=${selected > 0}\n`);
  } catch {
    console.warn('::warning::Lighthouse trace diagnostics unavailable; no trace artifact selected.');
  }
}
