import type { SceneProps } from "./types";

const FRAME = "var(--line-strong)";
const STRUCT = "var(--art-2)";
const STEEL = "var(--art-3)";
const ACCENT = "var(--accent)";
const INFO = "var(--info)";
const VOLT = "var(--volt)";

/**
 * The hypothetical-speed lab's drawing: a hand rolling a twist grip open, holding it,
 * and letting it come back.
 *
 * Three channels show one rotation, and they agree because they all come from the same
 * angle. The grip tilts, the dot on its end cap orbits, and the stripes on the barrel
 * travel. A stripe on a turning cylinder appears to slide along it, and the distance it
 * slides is that fraction of the barrel's circumference - 150 degrees of a 13 unit radius
 * is 34 units of surface - so the barrel never looks like it is slipping inside the twist.
 * The end cap is the honest tell: it is the one part that visibly goes around.
 *
 * The gesture returns to where it started, so the loop has no seam and nothing has to wrap.
 * Everything on the master clock shares `KEYS` and `SPLINES`, and every leg is eased from
 * rest to rest - the rule the home page wheelie follows since the choppiness fix. Only the
 * speed streaks run on their own clock, because the world going past is not part of the
 * twist; each of their periods divides 3.2s, so the whole frame repeats exactly.
 *
 * No numbers on this one. The lab's speed figure comes from the reader's own inputs, and a
 * drawn dial wearing a made-up reading would contradict the page it sits on.
 */
const DUR = "3.2s";
const KEYS = "0;0.3;0.55;0.85;1";
/** Roll on, hold, release, rest. The hold leg does not move, so its easing cannot matter. */
const SPLINES = "0.4 0 0.6 1; 0 0 1 1; 0.4 0 0.6 1; 0.4 0 0.6 1";

const GRIP = "178 100";
const CAP = "215 100";
/**
 * Five stops for the five keyTimes, the last one a rest. A shorter array is not a
 * slower motion: SMIL treats a values/keyTimes mismatch as an error and drops the
 * whole animation, so the grip sat still while the code plainly asked it to twist.
 */
const TWIST = [0, -13, -13, 0, 0];
const DEGREES = [0, 150, 150, 0, 0];
const SURFACE = [0, 34, 34, 0, 0];
const BOB = [0, -8, -8, 0, 0];

/** The ticks shoot forward while they fade, so only that leg needs easing. */
const SURGE_SPLINES = "0 0 1 1; 0 0 1 1; 0.1 0.7 0.4 1; 0 0 1 1";

/** Vertical streaks: the ground dropping away below the bike, brightest while the grip is open. */
const streaks = [
  { x: 80, h: 2.5, dur: "0.8s" },
  { x: 120, h: 2, dur: "1.6s" },
  { x: 200, h: 2.5, dur: "0.64s" },
  { x: 240, h: 2, dur: "0.8s" },
];

/** A dash period is 30 + 24, so a 216 shift lands the pattern exactly where it began. */
const SCROLL = "0;216";

const orbit = (deg: number, pivot: string) => `${deg} ${pivot}`;
const slide = (x: number) => `${x} 0`;

export function ThrottleTwist({ label }: SceneProps) {
  return (
    <svg viewBox="0 0 320 200" role="img" aria-label={label}>
      <title>{label}</title>

      <clipPath id="throttle-barrel">
        <rect x="138" y="87" width="78" height="26" rx="13" />
      </clipPath>

      {/* the world dropping away below - vertical streaks showing the ground falling */}
      <g>
        <animate attributeName="opacity" values="0.14;0.85;0.8;0.14;0.14" keyTimes={KEYS} calcMode="spline" keySplines={SPLINES} dur={DUR} repeatCount="indefinite" />
        {streaks.map((s) => (
          <line key={s.x} x1={s.x} y1="20" x2={s.x} y2="180" stroke={INFO} strokeWidth={s.h} strokeDasharray="30 24">
            <animate attributeName="stroke-dashoffset" values={SCROLL} dur={s.dur} repeatCount="indefinite" />
          </line>
        ))}
      </g>

      {/* the bar, its clamp and the riser it bolts to, running in from the left */}
      <path d="M46 100 H142" stroke={STEEL} strokeWidth="9" strokeLinecap="round" fill="none" />
      <path d="M52 100 L34 132" stroke={STRUCT} strokeWidth="8" strokeLinecap="round" fill="none" />
      <rect x="58" y="92" width="14" height="17" rx="4" fill={STRUCT} stroke={FRAME} strokeWidth="1" />
      {/* the brake lever, hanging under the bar so the hand has something to miss */}
      <path d="M120 108 Q104 128 78 140" stroke={STEEL} strokeWidth="5" strokeLinecap="round" fill="none" />

      {/* the wrist and forearm, animated to follow the hand: the arm moves up and down
          with the grip, and the palm is drawn over the end of the arm so the join is
          hidden where they differ. */}
      <g>
        <animateTransform
          attributeName="transform"
          type="translate"
          values={BOB.map(slide).join(";")}
          keyTimes={KEYS}
          calcMode="spline"
          keySplines={SPLINES}
          dur={DUR}
          repeatCount="indefinite"
        />
        <path d="M184 84 L138 4" stroke={ACCENT} strokeWidth="11" strokeLinecap="round" fill="none" />
        <path d="M167 71 L177 65" stroke={FRAME} strokeWidth="1.6" opacity="0.35" />
      </g>

      <g>
        <animateTransform attributeName="transform" type="rotate" values={TWIST.map((d) => orbit(d, GRIP)).join(";")} keyTimes={KEYS} calcMode="spline" keySplines={SPLINES} dur={DUR} repeatCount="indefinite" />

        {/* the grip: an outlined capsule, with the stripes riding on top of it */}
        <path d="M140 100 H214" stroke={STEEL} strokeWidth="28" strokeLinecap="round" fill="none" />
        <path d="M140 100 H214" stroke={STRUCT} strokeWidth="24" strokeLinecap="round" fill="none" />
        <g clipPath="url(#throttle-barrel)">
          <g>
            <animateTransform attributeName="transform" type="translate" values={SURFACE.map(slide).join(";")} keyTimes={KEYS} calcMode="spline" keySplines={SPLINES} dur={DUR} repeatCount="indefinite" />
            {[112, 134, 156, 178, 200, 222].map((x) => (
              <path key={x} d={`M${x} 86 L${x - 15} 114`} stroke={STEEL} strokeWidth="3" opacity="0.85" />
            ))}
          </g>
        </g>

        {/* the end cap, and the one dot that shows the barrel actually turning */}
        <circle cx="215" cy="100" r="9" fill="var(--well-deep)" stroke={STEEL} strokeWidth="2" />
        <g>
          <animateTransform attributeName="transform" type="rotate" values={DEGREES.map((d) => orbit(d, CAP)).join(";")} keyTimes={KEYS} calcMode="spline" keySplines={SPLINES} dur={DUR} repeatCount="indefinite" />
          <circle cx="215" cy="92" r="2.6" fill={VOLT} />
        </g>

        {/* the hand, sized to the grip rather than to the drawing: one closed fist across the
            barrel with the fingers only suggested by creases, the way the rider on the home
            page is one flat shape. Carving the fingers out as real notches made four separate
            prongs hanging in front of the bar, which is the thing that kept reading wrong. */}
        <g>
          <animateTransform
            attributeName="transform"
            type="translate"
            values={BOB.map(slide).join(";")}
            keyTimes={KEYS}
            calcMode="spline"
            keySplines={SPLINES}
            dur={DUR}
            repeatCount="indefinite"
          />
          <rect x="177" y="74" width="37" height="34" rx="14" fill={ACCENT} />
          {[189, 197, 205].map((x) => (
            <path key={x} d={`M${x} 104 Q${x + 1} 96 ${x + 3} 92`} stroke={FRAME} strokeWidth="1.4" opacity="0.32" fill="none" />
          ))}
          <path d="M180 88 Q172 92 171 100" stroke={ACCENT} strokeWidth="5.5" strokeLinecap="round" fill="none" opacity="0.85" />
        </g>
      </g>

      {/* the fx: at full twist a rush of dashes leaves the front of the grip. They fade to
          nothing before the loop restarts, so the leg that carries them back to the start is
          never seen. */}
      <g>
        <animate attributeName="opacity" values="0;0;0.9;0;0" keyTimes={KEYS} dur={DUR} repeatCount="indefinite" />
        <animateTransform attributeName="transform" type="translate" values="0 0;0 0;5 0;24 0;0 0" keyTimes={KEYS} calcMode="spline" keySplines={SURGE_SPLINES} dur={DUR} repeatCount="indefinite" />
        {[
          [234, 86, 15, 0.6],
          [230, 100, 22, 0.95],
          [234, 114, 15, 0.6],
        ].map(([x, y, len, op]) => (
          <path key={y} d={`M${x} ${y} h${len}`} stroke={VOLT} strokeWidth="2.8" strokeLinecap="round" opacity={op} />
        ))}
      </g>
    </svg>
  );
}
