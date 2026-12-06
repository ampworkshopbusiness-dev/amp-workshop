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
const ACCENT = "var(--accent)";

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
 * The rider is one flat color on purpose. It is the only figure on the site that moves, and
 * tying it to `--accent` means it follows the accent the reader picks in Settings instead of
 * arguing with it.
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
const PIVOT = "88 147";
/** The rider's hip: the legs stay on the pegs while everything above this leans back. */
const HIP = "132 104";
/** The neck, which is the pivot for the helmet's counter-roll. */
const NECK = "128 62";
/** Nose-up is counter-clockwise on screen, which is a negative angle in SVG. */
const LIFT = [0, -17.5, -15.5, -1.5, 0];
/**
 * Recline of the torso about the hip. At rest it is exactly zero, which is the point:
 * the figure used to be *drawn* about 18 degrees forward, so the lean changed degree
 * rather than kind and nothing read as "he leaned back".
 */
const LEAN = [0, -14, -12, -1, 0];
const SURGE = [0, 7, 8, 2, 0];

const orbit = (deg: number, pivot: string) => `${deg} ${pivot}`;

/**
 * The arm, solved at each of the five keyframes rather than rotated.
 *
 * The shoulder travels with the lean and the hand stays on the grip, so the elbow is
 * the only thing free: upper arm 28 and forearm 26 units, placed on the lower side of
 * the line between them. Limb length is constant across all five states - stretching an
 * arm is the thing that makes a stick figure read as wrong.
 *
 * This replaces an arm drawn *inside* the lean group, which pivots on the hip: the hand
 * sits 60 units from there, so the lean walked it off a 4-unit-wide bar.
 */
const ARM = [
  "M128 62 L150.7 78.4 L170 61",
  "M118 64.2 L145.4 69.6 L170 61",
  "M119.4 63.8 L146.3 71.6 L170 61",
  "M127.3 62.1 L150.3 78 L170 61",
  "M128 62 L150.7 78.4 L170 61",
];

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
  const lean = LEAN.map((d) => orbit(d, HIP)).join(";");
  const roll = LEAN.map((d) => orbit(-d * 0.7, NECK)).join(";");
  const surge = SURGE.map((d) => `${d} 0`).join(";");

  return (
    /*
     * The drawing is authored on a 320x200 grid but framed to a 246x154 window: the same 1.6
     * ratio, 1.3x closer. The window is set by what the cycle actually reaches - measured over
     * every keyframe with all three transforms applied and the stroke widths counted, the art
     * spans x 54-258.2 and y 30.5-178.5 (the rear guard and the front fender tip, the helmet
     * top at the crest, the tyres and the shadow on the ground line), so this box leaves 3.5
     * above, 2.5 below and about 20 either side. Anything that moves further than that needs
     * the window re-measured, and `thumb` is never used with this scene because its slice band
     * would move.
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

          {/* swingarm: the arm holding the wheel, mostly under the bodywork */}
          <path d="M88 147 L146 141" stroke={STRUCT} strokeWidth="5.5" strokeLinecap="round" fill="none" />

          {/* wheels: knobbies over spokes, and the rear one carrying the drive sprocket */}
          <g className="vw-spin" style={{ animationDuration: "1.15s" }}>
            <Knobby cx={88} cy={147} r={27} />
            <circle cx="88" cy="147" r="22" fill="none" stroke={STRUCT} strokeWidth="1.6" />
            <Spokes cx={88} cy={147} inner={8} outer={21} />
            <circle cx="88" cy="147" r="9" fill="var(--well-deep)" stroke={STRUCT} strokeWidth="1.6" />
            <Sprocket cx={88} cy={147} r={9} />
          </g>
          <circle cx="88" cy="147" r="3.4" fill={STEEL} />
          <g className="vw-spin" style={{ animationDuration: "0.72s" }}>
            <Knobby cx={222} cy={147} r={27} />
            <circle cx="222" cy="147" r="22" fill="none" stroke={STRUCT} strokeWidth="1.6" />
            <Spokes cx={222} cy={147} inner={8} outer={21} />
            <circle cx="222" cy="147" r="8" fill="var(--well-deep)" stroke={STRUCT} strokeWidth="1.4" />
          </g>
          <circle cx="222" cy="147" r="3.4" fill={STEEL} />

          {/* fork: one leg, one slider, the crown where they meet the steering head, and the
              bar stack on top of it */}
          <path d="M196 90 L222 147" stroke={STRUCT} strokeWidth="5.5" strokeLinecap="round" fill="none" />
          <path d="M191 94 L215 141" stroke={STEEL} strokeWidth="3" strokeLinecap="round" fill="none" opacity="0.7" />
          <path d="M190 82 Q198 78 207 84 L205 94 Q197 90 190 91 Z" fill={STRUCT} stroke={OUT} strokeWidth="1.4" />
          <path d="M196 90 L190 68" stroke={OUT} strokeWidth="4" strokeLinecap="round" fill="none" />
          <path d="M190 68 L168 60" stroke={STEEL} strokeWidth="4.5" strokeLinecap="round" fill="none" />
          <path d="M190 68 L205 71" stroke={STEEL} strokeWidth="3.5" strokeLinecap="round" fill="none" />

          {/* chain, low and tight between the two sprockets. Two runs, not one path, because
              they travel in opposite directions: the top run is pulled forward, the bottom
              run is fed back. */}
          <path d="M88 138 L152 128" stroke={STEEL} strokeWidth="2.2" strokeDasharray="4 3" fill="none">
            <animate attributeName="stroke-dashoffset" values="0;-42" dur="1.2s" repeatCount="indefinite" />
          </path>
          <path d="M88 156 L152 148" stroke={STEEL} strokeWidth="2.2" strokeDasharray="4 3" fill="none">
            <animate attributeName="stroke-dashoffset" values="0;42" dur="1.2s" repeatCount="indefinite" />
          </path>

          {/*
           * Bodywork, split the way the machine is actually built. The old drawing was one
           * 60x44 egg sitting over the motor, and a single round mass on two round wheels is
           * exactly the silhouette that reads as a blob. So: a thin seat that the hip lands
           * on, a tank that rises toward the bars, a side panel below it, and a deliberate
           * dark slot between the last two. The stepping - not the corner radius - is what
           * makes it look assembled, and the motor can is left visible underneath instead of
           * being buried inside the plastic.
           */}
          <path d="M120 108 L98 140" stroke={STRUCT} strokeWidth="4.5" strokeLinecap="round" fill="none" />
          <path d="M84 92 Q110 100 136 103 Q148 104 152 105 Q154 110 151 113 Q128 111 108 107 Q94 103 82 98 Q80 94 84 92 Z" fill={BODY} stroke={OUT} strokeWidth="1.6" />
          <path d="M88 95 Q112 102 148 106" stroke={OUT} strokeWidth="1.4" opacity="0.45" fill="none" />
          {/* rear guard: one arc stroked twice - outline, then fill - so it keeps an even
              thickness all the way round the tyre. As a filled polygon it kept collapsing
              into a blade that either buried itself in the knobby or floated off it. */}
          <path d="M59 122 Q70 111 84 107 Q94 105 102 106" stroke={OUT} strokeWidth="10" strokeLinecap="round" fill="none" />
          <path d="M59 122 Q70 111 84 107 Q94 105 102 106" stroke={BODY} strokeWidth="7" strokeLinecap="round" fill="none" />
          <path d="M151 106 Q155 92 174 88 Q192 85 201 95 Q203 102 199 108 Q180 104 163 107 Q154 110 151 106 Z" fill={BODY} stroke={OUT} strokeWidth="1.6" />
          <path d="M158 112 Q176 107 197 111 Q200 120 194 128 Q180 133 166 130 Q158 122 158 112 Z" fill={BODY} stroke={OUT} strokeWidth="1.6" />
          {/* the seam between tank and panel, cut in the background color so the two masses
              stay two masses */}
          <path d="M153 109 Q174 104 199 109" stroke="var(--well-deep)" strokeWidth="2.6" fill="none" />
          {/* the top edge catching the light, which is what makes a flat mass look rounded */}
          <path d="M158 96 Q178 89 197 95" stroke={OUT} strokeWidth="1.6" opacity="0.5" fill="none" />
          <path d="M163 120 Q176 125 190 123" stroke={VOLT} strokeWidth="2.6" opacity="0.6" fill="none" />
          {/* front number plate: tall, narrow, leaning with the fork */}
          <path d="M197 89 Q208 90 217 96 Q216 111 211 123 Q200 120 193 114 Q193 100 197 89 Z" fill={BODY} stroke={OUT} strokeWidth="1.6" />

          {/* rear shock, drawn over the panel because it is the one diagonal the clip art is
              built on - hiding it behind the plastic loses the shape of the machine */}
          <path d="M112 128 L140 104" stroke={OUT} strokeWidth="2.6" strokeLinecap="round" fill="none" />
          <path d="M120 122 L132 112" stroke={STRUCT} strokeWidth="6" strokeLinecap="round" fill="none" />
          {/* the spring as four coils laid across the shock's axis. A thick dashed line here
              looked like a zip, because dashes follow the path direction and a spring does
              not: its turns are perpendicular to it. */}
          <path d="M114.5 121.9 L119.5 128.1 M120.5 115.9 L125.5 122.1 M126.5 109.9 L131.5 116.1 M132.5 103.9 L137.5 110.1" stroke={STEEL} strokeWidth="2.4" strokeLinecap="round" fill="none" />

          {/* mid-drive motor: the round can where an engine would be */}
          <circle cx="152" cy="138" r="14" fill="var(--well-deep)" stroke={OUT} strokeWidth="2" />
          <Sprocket cx={152} cy={138} r={11} />
          {/* the cradle pipe under the can. Without it the motor is a disc glued to air. */}
          <path d="M139 146 Q152 154 169 144" stroke={OUT} strokeWidth="3" strokeLinecap="round" fill="none" />
          {/* the peg the foot rests on, in front of the can */}
          <rect x="142" y="152" width="19" height="4.5" rx="2.2" fill={STEEL} />

          {/* front fender: the underside follows the tyre arc and the mass tapers to a beak */}
          <path d="M198 100 Q222 96 244 112 Q254 120 256 128 Q246 120 232 114 Q214 108 199 108 Z" fill={BODY} stroke={OUT} strokeWidth="1.6" />

          {/*
           * The rider, upright and centred at rest, sitting on the seat rather than hovering
           * over it. Stiffness came from the whole upper body being one rigid group: the leg,
           * the back and the arm are now three separate chains.
           *
           * The leg is static and deliberately not animated. Both of its ends are bolted to
           * the machine - hip on the seat, foot on the peg - so a knee that bent would either
           * stretch the limb or slide the boot off the peg. All of the movement lives above
           * the hip, where the rider is actually free to move. Thigh 34.5 and shin 27.2 units.
           */}
          <path d="M132 104 L156.6 127.5 L150 151" stroke={ACCENT} strokeWidth="10" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          {/* one foot mass on the peg, same flat treatment as the hand */}
          <rect x="141" y="146" width="18" height="6.5" rx="3.2" fill={ACCENT} />
          <g>
            <animateTransform attributeName="transform" type="rotate" values={lean} keyTimes={KEYS} calcMode="spline" keySplines={SPLINES} dur={CYCLE} repeatCount="indefinite" />
            {/* a back that curves as it reclines: a straight torso plus a rotating head is
                what made the figure read as a plank with a ball on it */}
            <path d="M132 104 Q124 84 128 62" stroke={ACCENT} strokeWidth="13" strokeLinecap="round" fill="none" />
            <g>
              {/* the helmet rolls against the lean so the peak stays near level - a head that
                  tips back with the torso reads as a passenger being tipped, not a rider */}
              <animateTransform attributeName="transform" type="rotate" values={roll} keyTimes={KEYS} calcMode="spline" keySplines={SPLINES} dur={CYCLE} repeatCount="indefinite" />
              <path d="M128 62 L127 53" stroke={ACCENT} strokeWidth="7" strokeLinecap="round" fill="none" />
              <circle cx="126" cy="44" r="11.5" fill={ACCENT} />
              <path d="M132 38 Q143 41 146 45 Q137 46 131 45 Z" fill={ACCENT} />
            </g>
          </g>
          {/*
           * The arm is outside the lean group and re-solved per keyframe (see ARM), because the
           * shoulder travels with the back while the hand has to stay on the grip. One flat
           * stroke with an elbow, plus one hand mass - never individual fingers.
           */}
          <path d={ARM[0]} stroke={ACCENT} strokeWidth="7" fill="none" strokeLinecap="round" strokeLinejoin="round">
            <animate attributeName="d" values={ARM.join(";")} keyTimes={KEYS} calcMode="spline" keySplines={SPLINES} dur={CYCLE} repeatCount="indefinite" />
          </path>
          <ellipse cx="170" cy="61" rx="6.5" ry="4.8" fill={ACCENT} />
        </g>
      </g>
    </svg>
  );
}
