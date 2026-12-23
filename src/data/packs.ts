/**
 * The pack sizes riders actually name, in the words they use for them.
 *
 * A pack is sold as "48V" or "72V", never as "13S" or "13.3S x 3.7", and the
 * advertised number is not a clean multiple of any single cell voltage - it is a
 * name. So the list is authored rather than computed: a linear `S x 3.7` readout
 * invents sizes nobody sells and hides the ones everybody knows.
 *
 * `series` is what the labs need for the physics (full charge is 4.2 V per cell,
 * the cutoff is a per-cell floor), and `volts` is the label the owner sees. Both
 * are ordinary leaves in the content graph, so a wrong pairing is corrected from
 * the editing panel rather than by a rebuild.
 */
export interface PackSize {
  series: number;
  volts: number;
}

/** As the shop lists them, smallest to largest. */
export const packSizes: PackSize[] = [
  { series: 10, volts: 36 },
  { series: 13, volts: 48 },
  { series: 14, volts: 52 },
  { series: 16, volts: 60 },
  { series: 18, volts: 68 },
  { series: 20, volts: 72 },
  { series: 21, volts: 76 },
  { series: 22, volts: 81 },
  { series: 23, volts: 84 },
  { series: 24, volts: 88 },
  { series: 25, volts: 92 },
  { series: 26, volts: 96 },
  { series: 28, volts: 102 },
  { series: 29, volts: 106 },
  { series: 30, volts: 112 },
  { series: 32, volts: 120 },
];

/**
 * The listed size nearest a stored series count.
 *
 * A customer record can outlive an edit to this table, and the labs read their
 * numbers back from storage, so an unlisted value has to land somewhere rather
 * than crash the panel.
 */
/** Sizes above the ladder, for the game's auction packs. Matched exactly, never offered as a rung. */
const GAME_SIZES: PackSize[] = [
  { series: 40, volts: 144 },
  { series: 50, volts: 180 },
  { series: 66, volts: 240 },
];

export function packOf(series: number): { size: PackSize; index: number } {
  const game = GAME_SIZES.find((p) => p.series === series);
  if (game) return { size: game, index: packSizes.length - 1 };
  let best = 0;
  let gap = Infinity;
  packSizes.forEach((p, i) => {
    const d = Math.abs(p.series - series);
    if (d < gap) {
      gap = d;
      best = i;
    }
  });
  return { size: packSizes[best], index: best };
}
