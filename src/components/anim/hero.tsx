import type { SceneProps } from "./types";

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
 * The drawing is one traced silhouette plus two drawn wheels. The body path came from contouring
 * the reference PNG the owner picked, cut away where each tyre sits, so the machine keeps the
 * proportions of that picture while the wheels stay a graphic that can actually rotate. Nothing
 * here is a hand-placed tube any more, which is why the plastics, the subframe and the guards
 * finally read as one vehicle instead of a pile of strokes.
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
 * The bodywork, contoured out of the reference drawing and simplified to 2.2 units of
 * straight-line error on a 246-unit-wide window, so under 1% of the drawing's own width.
 *
 * Both tyre discs are cut out of it, so the boundary you see around each wheel is the drawn
 * `Knobby` underneath, not an edge of this path. Run `node scripts/trace-hero.mjs` if the
 * reference picture ever changes - it reproduces this string exactly, so it is generated
 * output and not something to nudge by hand.
 */
const SILHOUETTE =
  "M171.5,63.2,179.4,62.9,193.2,71.7,203.9,93.1,228.5,93.1,245.8,106.0,237.9,105.1,226.6,96.9,205.5,100.4,214.0,117.7,234.2,117.7,244.2,123.4,250.2,130.0,254.6,140.7,255.3,149.5,252.7,160.2,246.4,169.7,239.8,175.0,228.8,174.7,241.1,168.1,249.6,155.2,250.2,141.3,243.9,128.7,231.0,120.2,217.2,119.6,207.1,124.0,197.0,134.7,205.5,121.8,196.4,105.1,183.4,123.1,190.1,103.2,176.5,124.9,181.6,136.9,178.7,142.3,175.9,140.7,174.6,132.5,173.1,132.2,169.6,139.4,161.1,145.4,147.9,146.7,137.8,144.8,136.5,139.8,122.0,144.8,119.2,147.6,120.4,150.8,115.4,164.6,111.3,170.0,103.1,175.0,94.0,174.1,106.3,168.1,113.5,158.3,115.4,141.3,112.3,133.1,106.3,125.9,96.2,120.2,82.3,119.6,74.1,122.7,62.5,135.7,60.6,152.7,66.9,165.3,82.0,174.7,69.1,173.1,59.3,160.9,56.8,145.7,60.6,131.3,71.0,120.2,73.5,120.9,80.4,116.4,94.9,116.4,108.2,122.7,116.4,132.8,130.5,129.4,128.6,123.7,120.8,115.8,117.6,118.3,110.7,118.3,74.8,100.7,73.2,94.1,76.7,91.9,93.0,98.8,91.2,91.2,65.0,85.3,84.2,85.6,101.9,88.7,107.5,87.5,130.8,91.2,144.7,91.2,167.4,84.3,170.5,87.5,172.7,85.9,172.1,82.1,174.6,79.6,173.4,74.5,175.9,72.0,175.9,69.5,170.8,65.7ZM160.8,107.9,164.2,109.5,168.6,107.6,172.1,117.4,175.9,118.0,175.3,120.5,173.7,122.1,170.5,120.9,170.2,116.1,165.8,113.6,164.9,110.1,164.5,113.0,159.5,115.5,159.2,119.0,153.5,119.0,156.4,116.1,155.1,112.3ZM179.7,72.7,184.1,75.8,185.3,81.5,182.5,86.8,180.3,80.8,174.6,77.7,174.6,74.5ZM134.3,137.6,135.6,138.2,132.7,139.8,119.2,143.8,120.1,141.6ZM143.8,124.3,147.9,124.0,150.1,126.8,143.4,129.0Z";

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
     * every keyframe with both transforms applied and the 1.6 outline counted, the art spans
     * x 53.7-259.1 and y 38.8-178.7 (the bars at rest, the front tyre at the crest, the tyres
     * and the shadow on the ground line), which leaves about 12 above, 2 below and 20 either
     * side. The scale itself was solved the same way: 0.63 is the largest the trace can be and
     * still clear that box. Anything that moves further needs the window re-measured, and
     * `thumb` is never used with this scene because its slice band would move.
     */
    <svg viewBox="33 27 246 154" role="img" aria-label={label}>
      <title>{label}</title>

      {/* ground: a plain line plus a dash field that scrolls exactly ten periods per loop */}
      <path d="M0 175 H320" stroke={FRAME} strokeWidth="1.6" />
      <path d="M0 175 H320" stroke={VOLT} strokeWidth="2.2" strokeDasharray="14 10" opacity="0.45">
        <animate attributeName="stroke-dashoffset" values="0;240" dur="2.4s" repeatCount="indefinite" />
      </path>
      <ellipse cx="162" cy="175" rx="82" ry="3.5" fill="rgb(0 0 0 / 0.42)">
        <animate attributeName="rx" values="82;70;72;85;82" keyTimes={KEYS} dur={CYCLE} repeatCount="indefinite" />
        <animate attributeName="opacity" values="0.5;0.32;0.34;0.5;0.5" keyTimes={KEYS} dur={CYCLE} repeatCount="indefinite" />
      </ellipse>

      {/* the world going past, brightest while the wheel is up */}
      <g>
        <animate attributeName="opacity" values="0.14;0.8;0.7;0.35;0.14" keyTimes={KEYS} dur={CYCLE} repeatCount="indefinite" />
        {streaks.map((s) => (
          <line key={s.y} x1="20" y1={s.y} x2="300" y2={s.y} stroke={INFO} strokeWidth={s.w} strokeDasharray="34 26">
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
           * The wheels are the one part still drawn rather than traced: a traced tyre would
           * carry the fork and the swingarm inside it and spin those with the wheel. They sit
           * under the body path, which is cut away exactly where each tyre was, so the overlap
           * is hidden and the two parts read as one machine.
           */}
          <g className="vw-spin" style={{ animationDuration: "1.15s" }}>
            <Knobby cx={88} cy={147} r={26.7} />
            <circle cx="88" cy="147" r="21" fill="none" stroke={STRUCT} strokeWidth="1.6" />
            <Spokes cx={88} cy={147} inner={8} outer={20} />
            <circle cx="88" cy="147" r="8.5" fill="var(--well-deep)" stroke={STRUCT} strokeWidth="1.6" />
            <Sprocket cx={88} cy={147} r={8.5} />
          </g>
          <circle cx="88" cy="147" r="3.4" fill={STEEL} />
          <g className="vw-spin" style={{ animationDuration: "0.72s" }}>
            <Knobby cx={222.8} cy={147} r={26.7} />
            <circle cx="222.8" cy="147" r="21" fill="none" stroke={STRUCT} strokeWidth="1.6" />
            <Spokes cx={222.8} cy={147} inner={8} outer={20} />
            <circle cx="222.8" cy="147" r="7.5" fill="var(--well-deep)" stroke={STRUCT} strokeWidth="1.4" />
          </g>
          <circle cx="222.8" cy="147" r="3.4" fill={STEEL} />

          {/*
           * Bodywork, one traced mass. The old drawing was a dozen hand-placed tubes and
           * shells; the shape below is the reference picture's own outline, so the plastics,
           * the subframe and the guards agree with each other for the first time.
           */}
          <path d={SILHOUETTE} fill={BODY} fillRule="evenodd" stroke={OUT} strokeWidth="1.6" strokeLinejoin="round" />

        </g>
      </g>
    </svg>
  );
}
