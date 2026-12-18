/**
 * The Amp Workshop mark: a hex fastener with a bolt knocked out of it.
 *
 * Two cuts of one shape, because the master does not survive being shrunk:
 *
 * - `shear` (default from 28px up) is the full mark — the bolt is broken at the waist and
 *   the top half is shoved aside, which is the fault in the electrics. Under about 28px the
 *   3.4-unit gap eats the bolt and it reads as a green blob with a nick in it.
 * - `solid` (default below 28px) drops the shear and grows the bolt eight percent, the only
 *   knockout that still reads as a bolt at favicon size.
 *
 * Both cuts are one path with `fill-rule: evenodd` — no mask, no clip, no id to collide with
 * when a page draws the mark twice. Large-format files live in `public/brand/`.
 */

const HEX = "M4 32 18 8h28l14 24-14 24H18z";

/* The bolt split at y 30.3 / 33.7, the halves offset ±2.6, solved as plain polygons. */
const SHEAR =
  "M36.6 12 25.93 30.3 43.62 30.3 46.6 26 36.6 26 40.6 12Z" +
  " M18.74 33.7 17.4 36 26.4 36 23.4 52 38.67 33.7Z";

/* The same bolt scaled 1.08 about the centre, pre-multiplied. */
const SOLID = "M34.16 10.4 19.04 36.32 28.76 36.32 25.52 53.6 44.96 25.52 34.16 25.52 38.48 10.4Z";

/** Where the shear stops reading as a mark and starts reading as damage. */
const SHEAR_MIN = 28;

type Props = {
  size?: number;
  className?: string;
  /** Force a cut instead of letting the size pick it. */
  cut?: "shear" | "solid";
};

export function BrandMark({ size = 22, className, cut }: Props) {
  const sheared = cut ? cut === "shear" : size >= SHEAR_MIN;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <path fill="var(--volt)" fillRule="evenodd" d={`${HEX} ${sheared ? SHEAR : SOLID}`} />
    </svg>
  );
}
