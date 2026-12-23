// Pure maths shared by the harness and the comparison.

/** Percentile with linear interpolation between closest ranks. `sorted` must be ascending. */
export function percentile(sorted, p) {
  if (!sorted.length) return null;
  const rank = (p / 100) * (sorted.length - 1);
  const low = Math.floor(rank);
  const high = Math.ceil(rank);
  return sorted[low] + (sorted[high] - sorted[low]) * (rank - low);
}

export function round(value, digits = 3) {
  return value === null || value === undefined || !Number.isFinite(value) ? null : Number(value.toFixed(digits));
}

/** The one shape used for every repeated measurement: median plus the observed spread. */
export function spread(values, digits = 3) {
  const sorted = values.filter((value) => Number.isFinite(value)).sort((a, b) => a - b);
  if (!sorted.length) return null;
  return {
    median: round(percentile(sorted, 50), digits),
    min: round(sorted[0], digits),
    max: round(sorted.at(-1), digits),
    n: sorted.length,
  };
}

/** Collapse an array of same-shaped objects into one object of spreads (nested objects included). */
export function spreadAll(items, digits = 3) {
  const present = items.filter((item) => item !== null && item !== undefined);
  if (!present.length) return null;
  if (typeof present[0] === 'object') {
    const keys = new Set(present.flatMap((item) => Object.keys(item)));
    return Object.fromEntries([...keys].map((key) => [key, spreadAll(present.map((item) => item[key]), digits)]));
  }
  return spread(present, digits);
}

/** Before/after for one lower-is-better value (pass higherIsBetter for throughput). */
export function compareValues(before, after, higherIsBetter = false) {
  if (!Number.isFinite(before) || !Number.isFinite(after)) return { timesBetter: null, percentReduction: null };
  const [top, bottom] = higherIsBetter ? [after, before] : [before, after];
  const timesBetter = top === bottom ? 1 : bottom === 0 ? Infinity : top / bottom;
  const percentReduction = before === 0 ? (after === 0 ? 0 : null) : ((before - after) / before) * 100;
  return { timesBetter, percentReduction };
}
