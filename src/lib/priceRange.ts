/**
 * A part's price as a range instead of one figure.
 *
 * The top is a little under the dated public listing in `src/data/builds.ts`. The bottom is
 * an estimate of what the same part goes for second-hand, on sale, or through a private
 * supplier. Both shares are the shop's rule of thumb, so the page calls them estimates.
 */
const LOW_SHARE = 0.5;
const HIGH_SHARE = 0.9;

const tidy = (n: number) => {
  const step = n < 100 ? 5 : n < 1000 ? 10 : 50;
  return Math.round(n / step) * step;
};

export function usdRange(listed: number): [number, number] {
  return [tidy(listed * LOW_SHARE), tidy(listed * HIGH_SHARE)];
}

/** Adds the ranges as printed, so a parts list always matches its total. */
export function usdSumText(listed: number[]): string {
  const sum = (i: 0 | 1) => listed.reduce((n, l) => n + usdRange(l)[i], 0).toLocaleString("en-US");
  return `$${sum(0)}–${sum(1)}`;
}

/** "$90–160", or "$0" for something that costs nothing. */
export function usdRangeText(listed: number): string {
  const [low, high] = usdRange(listed);
  const top = high.toLocaleString("en-US");
  return high <= 0 || low === high ? `$${top}` : `$${low.toLocaleString("en-US")}–${top}`;
}
