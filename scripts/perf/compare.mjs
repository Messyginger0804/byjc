// Prints Markdown tables for one result file, or before/after ratios for two.
//   npm run perf:compare -- before.json after.json
import { readFileSync } from 'node:fs';
import { assertComparable, renderReport } from './lib/tables.mjs';

const files = process.argv.slice(2);
if (files.length < 1 || files.length > 2) {
  console.error('Usage: node scripts/perf/compare.mjs <before.json> [after.json]');
  process.exit(1);
}
const results = files.map((file) => JSON.parse(readFileSync(file, 'utf8')));
try {
  assertComparable(results);
} catch (error) {
  console.error(`${files.join(', ')}: ${error.message}`);
  process.exit(1);
}
process.stdout.write(renderReport(...results));
