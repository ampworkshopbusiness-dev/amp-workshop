import type { SceneProps } from "./types";

const FRAME = "var(--line-strong)";
const STRUCT = "var(--art-2)";
const STEEL = "var(--art-3)";
const VOLT = "var(--volt)";
const WARN = "var(--warn)";
const CYAN = "var(--cyan)";
const INFO = "var(--info)";

/**
 * The front-page drawing: a wheelie that lifts, pulls away and lands, then does it again
 * with no seam.
 *
 * "Smooth" here is a scheduling problem, not a drawing one. Every motion that belongs to
 * the cycle shares one 4.6s period, starts and ends on the same value, and is eased with
 * `keySplines` rather than stepped - so the loop boundary is two identical frames and
 * there is nothing for the eye to catch on. The streaks run on their own short periods and
 * fade to nothing at both ends, which is the other way to have no seam: they are invisible
 * at the moment the cycle repeats.
 *
 * All of it is SMIL, which means the preview pausing in `Scene.tsx` reaches it - and the
 * two spinning wheels are the one CSS part, stilled by `data-run="off"` in `index.css`.
 */
const CYCLE = "4.6s";
const KEYS = "0;0.3;0.46;0.58;0.86;1";
/** Rise, hold, small overshoot, land, settle. Five legs, so five splines. */
const SPLINES = "0.2 0.7 0.3 1; 0.42 0 0.58 1; 0.42 0 0.58 1; 0.55 0 0.85 0.4; 0.25 0.6 0.35 1";
const PIVOT = "88 147";
/** Nose-up is counter-clockwise on screen, which is a negative angle in SVG. */
const LIFT = [0, -17.5, -15, -18.5, -2.5, 0];
const LEAN = [0, -9, -7, -9.5, -1, 0];
const SURGE = [0, 6, 8, 7, 1.5, 0];

const orbit = (deg: number, pivot: string) => `${deg} ${pivot}`;

const streaks = [
  { y: 92, len: 36, dur: "1.15s", delay: "0s" },
  { y: 112, len: 48, dur: "0.95s", delay: "0.35s" },
  { y: 133, len: 28, dur: "1.3s", delay: "0.15s" },
  { y: 68, len: 22, dur: "1.05s", delay: "0.55s" },
];

/** Six spokes, drawn as three lines through the hub. */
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

export function Wheelie({ label }: SceneProps) {
  const lift = LIFT.map((d) => orbit(d, PIVOT)).join(";");
  const lean = LEAN.map((d) => orbit(d, "144 86")).join(";");
  const surge = SURGE.map((d) => `${d} 0`).join(";");

  return (
    <svg viewBox="0 0 320 200" role="img" aria-label={label}>
      <title>{label}</title>

      {/* ground: a plain line plus a dash field that scrolls exactly ten periods per loop */}
      <path d="M0 175 H320" stroke={FRAME} strokeWidth="1.6" />
      <path d="M0 175 H320" stroke={VOLT} strokeWidth="2.2" strokeDasharray="14 10" opacity="0.45">
        <animate attributeName="stroke-dashoffset" values="0;-240" dur="2.4s" repeatCount="indefinite" />
      </path>
      <ellipse cx="152" cy="179" rx="78" ry="5" fill="rgb(0 0 0 / 0.42)">
        <animate attributeName="rx" values="78;69;70;68;81;78" keyTimes={KEYS} dur={CYCLE} repeatCount="indefinite" />
        <animate attributeName="opacity" values="0.5;0.34;0.34;0.36;0.5;0.5" keyTimes={KEYS} dur={CYCLE} repeatCount="indefinite" />
      </ellipse>

      {/* the world going past, brightest while the wheel is up */}
      <g>
        <animate attributeName="opacity" values="0.14;0.85;0.9;0.82;0.3;0.14" keyTimes={KEYS} dur={CYCLE} repeatCount="indefinite" />
        {streaks.map((s) => (
          <line key={s.y} x1={206} y1={s.y} x2={206 + s.len} y2={s.y} stroke={INFO} strokeWidth="2" strokeLinecap="round">
            <animateTransform attributeName="transform" type="translate" values="50 0;-260 0" dur={s.dur} begin={s.delay} repeatCount="indefinite" />
            <animate attributeName="opacity" values="0;0.75;0" dur={s.dur} begin={s.delay} repeatCount="indefinite" />
          </line>
        ))}
      </g>

      {/* dust off the contact patch */}
      {[
        { x: 74, d: "0s" },
        { x: 66, d: "0.18s" },
      ].map((d) => (
        <circle key={d.x} cx={d.x} cy="170" r="3" fill={STEEL}>
          <animate attributeName="r" values="0;0;6;9;10;10" keyTimes={KEYS} dur={CYCLE} begin={d.d} repeatCount="indefinite" />
          <animate attributeName="opacity" values="0;0;0.45;0.2;0;0" keyTimes={KEYS} dur={CYCLE} begin={d.d} repeatCount="indefinite" />
        </circle>
      ))}

      <g>
        <animateTransform attributeName="transform" type="translate" values={surge} keyTimes={KEYS} calcMode="spline" keySplines={SPLINES} dur={CYCLE} repeatCount="indefinite" />
        <g>
          <animateTransform attributeName="transform" type="rotate" values={lift} keyTimes={KEYS} calcMode="spline" keySplines={SPLINES} dur={CYCLE} repeatCount="indefinite" />

          {/* frame: chainstay, seatstay, seat tube, top tube, down tube, head tube */}
          <path
            d="M88 147 L150 141 M88 147 L138 90 M138 90 L198 86 M150 141 L138 90 M150 141 L206 106 M198 86 L206 106"
            stroke={STRUCT}
            strokeWidth="5"
            strokeLinecap="round"
            fill="none"
          />
          <g transform="rotate(-35 172 124)">
            <rect x="150" y="116" width="44" height="15" rx="4" fill="var(--art-1)" stroke={STRUCT} strokeWidth="1.2" />
            <path d="M156 123.5 H188" stroke={VOLT} strokeWidth="2" opacity="0.55" />
          </g>
          <path d="M128 82 L149 85" stroke={STRUCT} strokeWidth="5" strokeLinecap="round" />
          <path d="M198 86 L205 76 L217 79" stroke={STRUCT} strokeWidth="4" fill="none" strokeLinecap="round" />
          <path d="M204 100 L222 147" stroke={STRUCT} strokeWidth="5.5" strokeLinecap="round" />
          <circle cx="150" cy="141" r="9" fill="none" stroke={STEEL} strokeWidth="2" />
          <path d="M150 141 L161 152" stroke={STEEL} strokeWidth="3" strokeLinecap="round" />
          <rect x="155" y="150.5" width="13" height="4" rx="1.5" fill={FRAME} />

          {/* rear wheel: a hub motor, so the can carries the magnets and turns slower */}
          <g className="vw-spin" style={{ animationDuration: "1.15s" }}>
            <circle cx="88" cy="147" r="27" fill="none" stroke={FRAME} strokeWidth="7" />
            <Spokes cx={88} cy={147} inner={7} outer={19} />
            <circle cx="88" cy="147" r="16" fill="var(--well-deep)" stroke={STRUCT} strokeWidth="1.5" />
            {Array.from({ length: 6 }).map((_, i) => {
              const a = (i / 6) * Math.PI * 2;
              return (
                <rect
                  key={i}
                  x={88 + Math.cos(a) * 12 - 2.5}
                  y={147 + Math.sin(a) * 12 - 2}
                  width="5"
                  height="4"
                  rx="1"
                  fill={i % 2 ? STEEL : VOLT}
                  opacity={i % 2 ? 0.8 : 0.9}
                  transform={`rotate(${(a * 180) / Math.PI + 90} ${88 + Math.cos(a) * 12} ${147 + Math.sin(a) * 12})`}
                />
              );
            })}
          </g>
          <circle cx="88" cy="147" r="3.4" fill={STEEL} />

          {/* front wheel: unloaded, so it spins faster than the ground the bike is leaving */}
          <g className="vw-spin" style={{ animationDuration: "0.72s" }}>
            <circle cx="222" cy="147" r="27" fill="none" stroke={FRAME} strokeWidth="6.5" />
            <Spokes cx={222} cy={147} inner={7} outer={20} />
            <circle cx="222" cy="147" r="10" fill="var(--well-deep)" stroke={STRUCT} strokeWidth="1.4" />
          </g>
          <circle cx="222" cy="147" r="3.4" fill={STEEL} />

          {/* legs stay on the pedals while the upper body leans back */}
          <path d="M144 86 L168 110 L158 146" stroke={CYAN} strokeWidth="7.5" fill="none" strokeLinecap="round" opacity="0.85" />
          <g>
            <animateTransform attributeName="transform" type="rotate" values={lean} keyTimes={KEYS} calcMode="spline" keySplines={SPLINES} dur={CYCLE} repeatCount="indefinite" />
            <path d="M144 86 L174 60" stroke={CYAN} strokeWidth="10" strokeLinecap="round" opacity="0.9" />
            <path d="M174 60 L191 71 L209 78" stroke={CYAN} strokeWidth="6" fill="none" strokeLinecap="round" opacity="0.9" />
            <circle cx="184" cy="54" r="8.5" fill={WARN} />
            <path d="M186 58 L196 60" stroke={WARN} strokeWidth="3.5" strokeLinecap="round" />
          </g>
        </g>
      </g>
    </svg>
  );
}
