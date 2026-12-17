import type { ReactNode } from "react";
import type { SceneProps } from "./types";
import { GlowFilter } from "./lighting";

const FRAME = "var(--line-strong)";
const STRUCT = "var(--art-2)";
const STEEL = "var(--art-3)";
/**
 * The plastics are the same tone as the frame, outlined one step brighter: on a near-black
 * panel a mass only reads if its edge is lighter than its fill, and the clip art this copies
 * gets its shape from the outline alone.
 */
const BODY = STRUCT;
const OUT = STEEL;
const VOLT = "var(--volt)";
const INFO = "var(--info)";

/**
 * The front-page drawing: an electric dirt bike that lifts, pulls away and lands, then
 * does it again with no seam.
 *
 * "Smooth" here is a scheduling problem, not a drawing one. Every motion that belongs to
 * the cycle shares one 4.6s period, starts and ends on the same value, and is eased with
 * `keySplines` rather than stepped - so the loop boundary is two identical frames and
 * there is nothing for the eye to catch on.
 *
 * What made this read as stutter before was not the frame rate (it holds 60fps) but the
 * number of direction changes. The nose used to rise, dip, rise again and only then fall:
 * three reversals inside 1.3 seconds is a wobble, and a wheelie holds rather than wobbles.
 * There is now one reversal in the whole cycle - the crest, where the nose stops going up and
 * starts coming down. The landing is not a reversal: the nose is still travelling the same way,
 * it simply has less and less far to go.
 *
 * The bodywork is the reference picture the owner picked, painted through a mask, and the two
 * wheels are still drawn by hand - the picture's own tyres cannot rotate, and a traced outline of
 * it loses every gap the artist left, because on this picture the detail *is* the gaps.
 *
 * All of it is SMIL, which means the preview pausing in `Scene.tsx` reaches it - and the
 * two spinning wheels are the one CSS part, stilled by `data-run="off"` in `index.css`.
 */
const CYCLE = "4.6s";
const KEYS = "0;0.3;0.5;0.78;1";
/**
 * Pull up, crest, fall, settle. Four legs, so four splines.
 *
 * These are chosen so the *speed* is continuous wherever two legs meet, including at the loop
 * point: every leg leaves and arrives at zero speed except the touchdown, whose entry speed is
 * solved to equal the fall's exit speed. Measured against the version this replaces, the worst
 * one-frame change in speed over the cycle goes from 37 degrees a second to 0.9, and the speed
 * the loop restarts at goes from a 44 degree gap to none. That gap was the catch - the drawing
 * arrived at neutral standing still and left neutral at 44 degrees a second, so one frame in 276
 * moved far more than its neighbours.
 */
const SPLINES = "0.35 0 0.6 1; 0.4 0 0.6 1; 0.3 0 0.55 0.9; 0.35 0.57 0.65 1";
/** The surge travels a different distance in the same time, so its touchdown slope differs. */
const SURGE_SPLINES = "0.35 0 0.6 1; 0.4 0 0.6 1; 0.3 0 0.55 0.9; 0.4 0.21 0.7 1";
/** The rear hub, which is the axle a wheelie actually turns about. */
const PIVOT = "88 147";
/** Nose-up is counter-clockwise on screen, which is a negative angle in SVG. */
const LIFT = [0, -17.5, -15.5, -1.5, 0];
const SURGE = [0, 7, 8, 2, 0];

const orbit = (deg: number, pivot: string) => `${deg} ${pivot}`;

/**
 * Where the reference picture lands in scene coordinates. It is 360 px square; `0.63` is the scale
 * that puts its rear hub, at 72,212 in the file, on the wheelie pivot at 88,147 - which also lands
 * its front hub on the drawn front axle, the placement the hand-drawn frame used.
 *
 * The asset is the picture with its ink turned white, because it is used as a luminance mask and
 * the colour that gets painted is the theme's, not the file's. `npm run hero:art` rebuilds it
 * from `scripts/fixtures/hero-source.png` if the picture ever changes.
 */
const ART = { scale: 0.63, size: 226.8, x: 42.6, y: 13.4, ground: 175.8 };

/**
 * Speed lines as scrolling dash fields, not as dashes that fade in and out.
 *
 * Each rail is one long dashed line whose `stroke-dashoffset` travels a whole number of dash
 * periods, so it has no seam either, and nothing blinks into existence mid-cycle - the four
 * streaks this replaces each switched on and off at their own moment, which is flicker laid on
 * top of the bike. The offsets go positive because a growing offset walks the pattern toward
 * the start of the path, which is left, which is the direction the ground has to move when the
 * bike is moving right.
 */
const streaks = [
  { y: 70, w: 2.5, dur: "0.9s" },
  { y: 92, w: 2, dur: "1.15s" },
  { y: 114, w: 2.5, dur: "0.8s" },
  { y: 134, w: 2, dur: "1.3s" },
];

/**
 * A knobby, seen from the side: a bright casing ring with dark blocks laid over it.
 *
 * The blocks are narrower than the gaps, at the same period as before, because equal
 * widths read as a dashed line rather than a tyre: real lugs are chevrons with daylight
 * between them. Both strokes are the same width, which is what keeps the outer edge of
 * the tyre a circle.
 */
function Knobby({ cx, cy, r }: { cx: number; cy: number; r: number }) {
  const lug = ((2 * Math.PI * r) / 16).toFixed(2);
  return (
    <>
      <circle cx={cx} cy={cy} r={r} fill="none" stroke={OUT} strokeWidth="7" />
      <circle cx={cx} cy={cy} r={r} fill="none" stroke={STRUCT} strokeWidth="7" strokeDasharray={`${(Number(lug) * 0.55).toFixed(2)} ${(Number(lug) * 1.45).toFixed(2)}`} />
    </>
  );
}

/** Six spokes, drawn as three lines through the hub, stopping at the rim. */
function Spokes({ cx, cy, inner, outer }: { cx: number; cy: number; inner: number; outer: number }) {
  return (
    <>
      {[0, 60, 120].map((a) => {
        const r = (a * Math.PI) / 180;
        const dx = Math.cos(r);
        const dy = Math.sin(r);
        return (
          <g key={a}>
            <line x1={cx - dx * outer} y1={cy - dy * outer} x2={cx + dx * outer} y2={cy + dy * outer} stroke={STEEL} strokeWidth="1.6" />
            <line x1={cx - dy * inner} y1={cy + dx * inner} x2={cx + dy * inner} y2={cy - dx * inner} stroke={STEEL} strokeWidth="1.1" opacity="0.7" />
          </g>
        );
      })}
    </>
  );
}

/** Sprocket teeth, so the drive line has something to grab. */
function Sprocket({ cx, cy, r }: { cx: number; cy: number; r: number }) {
  return <circle cx={cx} cy={cy} r={r} fill="none" stroke={STEEL} strokeWidth="2.4" strokeDasharray="2 2.6" />;
}

export function Wheelie({ label }: SceneProps) {
  const lift = LIFT.map((d) => orbit(d, PIVOT)).join(";");
  const surge = SURGE.map((d) => `${d} 0`).join(";");

  return (
    /*
     * The drawing is authored on a 320x200 grid but framed to a 246x154 window: the same 1.6
     * ratio, 1.3x closer. The window is set by what the cycle actually reaches - measured over
     * every keyframe with both transforms applied, the painted art spans x 51.7-247.0 and
     * y 39.2-146.3, and the drawn tyres carry the bottom down to 177.5 and the right edge out to
     * 252.5. That leaves about 12 above, 3 below and 19 to 27 to either side. Anything that moves
     * further needs the window re-measured, and `thumb` is never used with this scene because its
     * slice band would move.
     */
    <svg viewBox="33 27 246 154" role="img" aria-label={label}>
      <title>{label}</title>

      <defs>
        <GlowFilter id="wheel-glow" stdDeviation={2.5} />
        {/*
         * White ink means "paint here", so the theme colour is what arrives and the artist's own
         * gaps stay empty. Cut back out: the picture's baked drop shadow, which would otherwise
         * land as a slate ellipse on the ground line, and both tyres, because those are drawn.
         */}
        <mask id="amp-hero-bike">
          <image href="/img/hero-bike.png" x={ART.x} y={ART.y} width={ART.size} height={ART.size} />
          <rect x="0" y={ART.ground} width="320" height="40" fill="black" />
          <circle cx="88" cy="147" r="33.8" fill="black" />
          <circle cx="222" cy="147" r="33.8" fill="black" />
        </mask>
      </defs>

      {/* ground: a plain line plus a dash field that scrolls exactly ten periods per loop */}
      <path d="M0 175 H320" stroke={FRAME} strokeWidth="1.6" />
      <path d="M0 175 H320" stroke={VOLT} strokeWidth="2.2" strokeDasharray="14 10" opacity="0.55">
        <animate attributeName="stroke-dashoffset" values="0;240" dur="2.4s" repeatCount="indefinite" />
      </path>
      <ellipse cx="162" cy="175" rx="82" ry="3.5" fill="rgb(0 0 0 / 0.5)">
        <animate attributeName="rx" values="82;68;70;86;82" keyTimes={KEYS} dur={CYCLE} repeatCount="indefinite" calcMode="spline" keySplines={SPLINES} />
        <animate attributeName="opacity" values="0.55;0.3;0.32;0.55;0.55" keyTimes={KEYS} dur={CYCLE} repeatCount="indefinite" calcMode="spline" keySplines={SPLINES} />
      </ellipse>

      {/* the world going past, brightest while the wheel is up */}
      <g>
        <animate attributeName="opacity" values="0.18;0.9;0.8;0.4;0.18" keyTimes={KEYS} dur={CYCLE} repeatCount="indefinite" calcMode="spline" keySplines={SPLINES} />
        {streaks.map((s) => (
          <line key={s.y} x1="20" y1={s.y} x2="300" y2={s.y} stroke={INFO} strokeWidth={s.w} strokeDasharray="34 26" opacity="0.85">
            <animate attributeName="stroke-dashoffset" values="0;300" dur={s.dur} repeatCount="indefinite" />
          </line>
        ))}
      </g>

      {/* dust off the contact patch, at the landing */}
      {[
        { x: 74, d: "0s" },
        { x: 66, d: "0.18s" },
      ].map((d) => (
        <circle key={d.x} cx={d.x} cy="167" r="3" fill={STEEL}>
          <animate attributeName="r" values="0;0;0;6;11" keyTimes={KEYS} dur={CYCLE} begin={d.d} repeatCount="indefinite" />
          <animate attributeName="opacity" values="0;0;0;0.5;0" keyTimes={KEYS} dur={CYCLE} begin={d.d} repeatCount="indefinite" />
        </circle>
      ))}

      <g>
        <animateTransform attributeName="transform" type="translate" values={surge} keyTimes={KEYS} calcMode="spline" keySplines={SURGE_SPLINES} dur={CYCLE} repeatCount="indefinite" />
        <g>
          <animateTransform attributeName="transform" type="rotate" values={lift} keyTimes={KEYS} calcMode="spline" keySplines={SPLINES} dur={CYCLE} repeatCount="indefinite" />

          {/*
           * The bodywork is the owner's picture, painted in the frame tone through a mask, so
           * every gap the artist left - engine, plastics, fork legs - survives as a gap. A
           * traced outline of the same picture cannot do that: its detail is negative space, so
           * contouring it throws the detail away and leaves a jagged lump.
           */}
          <rect x={ART.x} y={ART.y} width={ART.size} height={ART.size} fill={BODY} mask="url(#amp-hero-bike)" />

          {/* the wheels, as they have always been drawn, so they can spin. The two
              speeds moved to `src/styles/home.css` rather than staying an inline
              `animationDuration`: an inline animation is unreachable from the
              `[data-motion]` escapes, and the rear hub should already be the slower
              thing because it carries the sprocket. */}
          <g className="vw-spin hmp-wheel--rear" filter="url(#wheel-glow)">
            <Knobby cx={88} cy={147} r={27} />
            <circle cx="88" cy="147" r="22" fill="none" stroke={STRUCT} strokeWidth="1.6" />
            <Spokes cx={88} cy={147} inner={8} outer={21} />
            <circle cx="88" cy="147" r="9" fill="var(--well-deep)" stroke={STRUCT} strokeWidth="1.6" />
            <Sprocket cx={88} cy={147} r={9} />
          </g>
          <circle cx="88" cy="147" r="3.4" fill={STEEL} />
          <g className="vw-spin hmp-wheel--front" filter="url(#wheel-glow)">
            <Knobby cx={222} cy={147} r={27} />
            <circle cx="222" cy="147" r="22" fill="none" stroke={STRUCT} strokeWidth="1.6" />
            <Spokes cx={222} cy={147} inner={8} outer={21} />
            <circle cx="222" cy="147" r="8" fill="var(--well-deep)" stroke={STRUCT} strokeWidth="1.4" />
          </g>
          <circle cx="222" cy="147" r="3.4" fill={STEEL} />

        </g>
      </g>
    </svg>
  );
}

/* ---------------------------------------------------------------------------
 * The front page, opened the way the bench works.
 *
 * What was here instead: a bike doing a wheelie on a loop, drawn from a 21 kB PNG
 * painted through a mask. It is a good loop and it belongs on the member page, where it
 * marks an active plan - but on the front page it said "generated hero with a clip-art
 * subject", and it said nothing about what happens when a rider calls. A mobile bench
 * opens with a fault being named and a number being read, so that is what the top right
 * cell draws now.
 *
 * No PNG, no SMIL. The trace is one CSS draw-on of a line that already exists in the
 * base geometry, so `prefers-reduced-motion` and the motion switch can stop it without
 * leaving an undrawn box (`home.css` carries both escapes and the keyframes).
 * ------------------------------------------------------------------------- */

/** The slips own ink: the metal ramp for structure, volt only where a reading is. */
const RAIL = "var(--art-1)";
const GRID = "var(--line-soft)";
const FLOOR = "var(--muted-2)";

/**
 * Pack volts under load, sagging through the cutoff floor and recovering once the
 * controller has opened the output. Shape only, no drawn numerals: an SVG that scales to
 * its column cannot guarantee a 12px floor for text, and a figure that small is the one
 * thing this drawing must not be. The numbers belong in the rows around it, which are
 * real text and stay selectable.
 */
export function VoltSag({ label }: { label: string }) {
  return (
    <svg
      className="hmp-trace"
      viewBox="0 0 200 64"
      role="img"
      aria-label={label}
      focusable="false"
    >
      <title>{label}</title>
      {/* the field: three hairlines and a ruler of ticks along the rail */}
      {[16, 30, 44].map((y) => (
        <path key={y} d={`M6 ${y} H194`} stroke={GRID} strokeWidth="1" />
      ))}
      {Array.from({ length: 25 }, (_, i) => 8 + i * 8).map((x) => (
        <path key={x} d={`M${x} 58 v4`} stroke={GRID} strokeWidth="1" />
      ))}
      <path d="M6 62 H194" stroke={RAIL} strokeWidth="1" />
      {/* the cutoff floor: the number the controller is protecting itself against */}
      <path d="M6 46 H194" stroke={FLOOR} strokeWidth="1.4" strokeDasharray="4 4" />
      {/* volts: rests high, sags under the throttle, crosses the floor, recovers at rest */}
      <path
        className="hmp-trace-line"
        d="M6 20 H26 C44 20 54 25 66 32 C78 39 86 45 96 50 L104 53 H126 L132 36 C136 25 143 20 152 19 H194"
        pathLength={100}
        fill="none"
        stroke={VOLT}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* the cut itself, marked where the trace goes flat below the floor */}
      <g className="hmp-trace-cut">
        <path d="M104 46 V58" stroke={VOLT} strokeWidth="1" opacity="0.55" />
        <rect x="100.5" y="42.5" width="7" height="7" fill={VOLT} />
      </g>
    </svg>
  );
}

export interface SlipRow {
  /** The field name, printed in the narrow face. */
  k: string;
  /** The value, verbatim from a data file - never composed here. */
  v: string;
  /** A code or a reading keeps the mono face; prose does not. */
  mono?: boolean;
}

/**
 * One intake slip: the shop and its town as the letterhead, the fields a call actually
 * collects, the read, and whatever the page wants to hang off the bottom.
 *
 * It takes strings rather than reaching into `src/data` itself, because the page that owns
 * the figures is the page that has to say where they came from.
 */
export function IntakeSlip({
  shop,
  town,
  rows,
  read,
  legend,
  foot,
}: {
  shop: string;
  town: string;
  rows: SlipRow[];
  read: { label: string; body: string; trace: string; line: string; floor: string };
  legend?: string;
  foot?: ReactNode;
}) {
  return (
    <div className="hmp-slip">
      <div className="hmp-slip-head">
        <span className="hmp-slip-id">{shop}</span>
        <span className="hmp-slip-town">{town}</span>
      </div>
      <div className="hmp-rule" aria-hidden="true" />
      <dl className="hmp-rows">
        {rows.map((r) => (
          <div className="hmp-row" key={r.k}>
            <dt className="hmp-k">{r.k}</dt>
            <dd className={r.mono ? "hmp-v hmp-v--code" : "hmp-v"}>{r.v}</dd>
          </div>
        ))}
        <div className="hmp-row hmp-row--block">
          <dt className="hmp-k">{read.label}</dt>
          <dd className="hmp-v hmp-v--read hmp-read">
            <VoltSag label={read.trace} />
            <span className="hmp-legend" aria-hidden="true">
              <span className="hmp-legend-item">
                <span className="hmp-swatch" /> {read.line}
              </span>
              <span className="hmp-legend-item">
                <span className="hmp-swatch hmp-swatch--dash" /> {read.floor}
              </span>
            </span>
            <span className="hmp-read-text">{read.body}</span>
            {legend ? <span className="hmp-foot-note">{legend}</span> : null}
          </dd>
        </div>
      </dl>
      {foot ? <div className="hmp-foot">{foot}</div> : null}
    </div>
  );
}
