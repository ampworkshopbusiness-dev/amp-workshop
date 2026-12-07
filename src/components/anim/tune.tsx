import type { SceneProps } from "./types";
import { GlowFilter } from "./lighting";

const FRAME = "var(--line-strong)";
const STRUCT = "var(--art-2)";
const STEEL = "var(--art-3)";
const ACCENT = "var(--accent)";
const INFO = "var(--info)";
const VOLT = "var(--volt)";
const CYAN = "var(--cyan)";

/**
 * The tuning lab's drawing: a chain climbing onto a bigger ring while the bike holds its speed.
 *
 * The whole gear trade in one mechanism, and the physics of it is the part a drawing can say
 * honestly. The wheel turns at a steady four revolutions a loop, so the chain travels at a steady
 * speed - the cog did not change, and chain speed is the cog's circumference times wheel rpm. The
 * front is what changes: a ring half again as wide has to pull that same chain with a crank turning
 * slower, and a slower crank at the same road speed is exactly what a taller gear is. Nobody is
 * pedalling harder here; the pedals just get further between.
 *
 * Three clocks that agree because 4s is built out of all of them: the master loop (the ring grows
 * and shrinks back, so the gesture has no seam), the wheel at a linear 1440 degrees, and the chain
 * over thirteen dash periods. The crank carries the argument, so its rate is not eased - it is
 * encoded in the angle per leg, 240 degrees a second while the ring is small and 160 while it is
 * big, which is 12:18 against 12:27, and lands on exactly two turns by the end of the loop. Only
 * the radius legs get the rest-to-rest easing the home page wheelie established.
 *
 * The teeth are a dashed stroke rather than drawn teeth on purpose: as the radius animates, the
 * dashes redistribute around the circle, so a bigger ring automatically carries more of them. That
 * is the one fact about gearing nobody argues with, and it costs one attribute.
 *
 * Hub motors skip the crank and grow the rear wheel instead - the motor is the wheel, so gearing
 * changes show as a bigger tire. Mid-drives keep the crank but the sprocket color shifts with the
 * ratio, and the pedal disappears because the motor does the work.
 */
const DUR = "4s";
/** Hold, climb, hold, come back, hold. A leg that does not move cannot be eased wrongly. */
const KEYS = "0;0.075;0.175;0.825;0.925;1";
const SPLINES = "0 0 1 1; 0.4 0 0.6 1; 0 0 1 1; 0.4 0 0.6 1; 0 0 1 1";

const HUB = "240 130";
const RING = [18, 18, 27, 27, 18, 18];
const COG = 12;
/** Bottom of the tire lands on the bench line, so the bike is standing on something. */
const WHEEL = 46;

const TURN = [0, 1440];
/** A dash period is 12 + 12, and 13 of them is 312 units - one full loop of chain, no jump. */
const CHAIN = "0;-312";

const orbit = (deg: number, pivot: string) => `${deg} ${pivot}`;
const angles = (list: number[], pivot: string) => list.map((d) => orbit(d, pivot)).join(";");
/** Spokes, so the wheel's steady rate is the one thing the eye can lock onto. */
const SPOKES = [0, 72, 144, 216, 288];

/**
 * How much the sprocket grows per 0.1 of ratio change. The outer ring radius scales with this,
 * so a taller gear visibly fills more of the drawing.
 */
const SPROCKET_GROWTH_PER_TENTH = 3;

export function TuneGears({ label, motorKind, sprocketRatio, tireTexture, tireDiameterIn, batteryAmps, phaseAmps, weightLb }: SceneProps & { motorKind?: "hub-dd" | "hub-geared" | "mid"; sprocketRatio?: number; tireTexture?: string; tireDiameterIn?: number; batteryAmps?: number; phaseAmps?: number; weightLb?: number }) {
  const isMid = motorKind === "mid";
  const ratio = sprocketRatio ?? 1;
  const sprocketGrowth = Math.max(0, (ratio - 1) * 10) * SPROCKET_GROWTH_PER_TENTH;
  const ringRadius = RING.map((r) => r + sprocketGrowth);
  /** Hub motors grow the rear wheel instead of the sprocket - the motor is the wheel. */
  const hubWheelGrowth = isMid ? 0 : sprocketGrowth;

  /**
   * Tire diameter scales the wheel. Base is 26" (WHEEL=46), so scale factor is tireDiameterIn/26.
   */
  const tireScale = tireDiameterIn ? tireDiameterIn / 26 : 1;
  const wheelRadius = WHEEL * tireScale;

  /**
   * Tire texture changes the wheel's visual tread pattern.
   * Knobbies get a dashed stroke, dual sport gets a lighter dash, super motor gets a subtle dash,
   * and slicks get a solid stroke.
   */
  const tireStrokeDash = tireTexture === "knobby" ? "8 6" : tireTexture === "dual" ? "5 4" : tireTexture === "supermoto" ? "3 3" : "none";

  /** Thermal visualization: phase amps heat up the sprocket/motor. */
  const phaseHeat = phaseAmps ? Math.min(1, phaseAmps / 300) : 0;
  /** Chain thickness scales with battery amps - more current = thicker chain. */
  const chainWidth = batteryAmps ? Math.max(2.5, Math.min(5, 2.5 + batteryAmps / 60)) : 3.2;
  /** Weight compresses the suspension - the whole bike sits lower. */
  const weightDrop = weightLb ? Math.min(8, (weightLb - 120) / 40) : 0;

  /** Dyno speedometer: base speed 40mph, varies with battery amps (more current = faster) */
  const dynoMph = 40 + (batteryAmps ? Math.min(10, batteryAmps / 10) : 0);
  /** Wheel spin duration: faster when dyno shows higher speed */
  const wheelSpinDur = 4 / (dynoMph / 40);
  /** Wind streak length: longer when going faster */
  const windStreakLength = 20 + (dynoMph - 40) * 3;

  return (
    <svg viewBox="0 0 320 200" role="img" aria-label={label}>
      <title>{label}</title>
      <defs>
        <GlowFilter id="chain-glow" stdDeviation={2} />
      </defs>

      {/* Dyno speedometer in background - massive screen showing 40-45mph */}
      <g opacity="0.15">
        <rect x="10" y="10" width="100" height="60" rx="4" fill="none" stroke={CYAN} strokeWidth="1.5" />
        <text x="60" y="30" textAnchor="middle" fill={CYAN} fontSize="8" fontFamily="var(--font-mono)">MPH</text>
        <text x="60" y="50" textAnchor="middle" fill={CYAN} fontSize="16" fontFamily="var(--font-mono)" fontWeight="bold">
          {dynoMph.toFixed(0)}
          <animate attributeName="opacity" values="1;0.7;1" dur="2s" repeatCount="indefinite" />
        </text>
        {/* Chart line showing constant speed */}
        <path d="M15 55 Q30 52 45 53 T75 52 T95 53" fill="none" stroke={CYAN} strokeWidth="1" opacity="0.6" />
      </g>

      {/* Wind streaks - vertical, going bottom to top, length varies with speed */}
      <g opacity="0.3">
        {[30, 50, 70, 90, 110].map((x, i) => (
          <line
            key={i}
            x1={x}
            y1="180"
            x2={x}
            y2={180 - windStreakLength}
            stroke={CYAN}
            strokeWidth="1.5"
            strokeLinecap="round"
            opacity="0.5"
          >
            <animate
              attributeName="y1"
              values="180;20;180"
              dur={`${2 + i * 0.3}s`}
              repeatCount="indefinite"
            />
            <animate
              attributeName="y2"
              values={`${180 - windStreakLength};${20 - windStreakLength};${180 - windStreakLength}`}
              dur={`${2 + i * 0.3}s`}
              repeatCount="indefinite"
            />
          </line>
        ))}
      </g>

      {/* Hand on throttle - moves back and forth based on speed */}
      <g transform="translate(280, 80)">
        <g>
          <animateTransform
            attributeName="transform"
            type="rotate"
            values={`0 0 0;${-10 - (dynoMph - 40)} 0 0;0 0 0`}
            dur="3s"
            repeatCount="indefinite"
          />
          {/* Throttle grip */}
          <rect x="-3" y="-15" width="6" height="30" rx="3" fill={STRUCT} stroke={FRAME} strokeWidth="1.5" />
          {/* Hand */}
          <ellipse cx="0" cy="-5" rx="8" ry="12" fill={STEEL} opacity="0.6" />
          <path d="M-6 -10 Q0 -15 6 -10" fill="none" stroke={FRAME} strokeWidth="1.5" />
        </g>
      </g>

      {/* the wheel, and nothing on this page changes its rate - the speed being held */}
      <g transform={`translate(0, ${weightDrop})`}>
        <animateTransform attributeName="transform" type="rotate" values={angles(TURN, HUB)} dur={`${wheelSpinDur}s`} calcMode="linear" repeatCount="indefinite" />
        <circle cx="240" cy="130" r={wheelRadius + hubWheelGrowth} fill="none" stroke={STEEL} strokeWidth="9" opacity="0.45" strokeDasharray={tireStrokeDash} />
        {SPOKES.map((deg) => (
          <line
            key={deg}
            x1="240"
            y1="130"
            x2={240 + (wheelRadius + hubWheelGrowth - 5) * Math.cos((deg * Math.PI) / 180)}
            y2={130 + (wheelRadius + hubWheelGrowth - 5) * Math.sin((deg * Math.PI) / 180)}
            stroke={STRUCT}
            strokeWidth="2"
            opacity="0.6"
          />
        ))}
      </g>

      {/* the rest of the cluster behind the live cog, so a stack of cogs is what the eye finds there */}
      {[16, 8].map((r) => (
        <circle key={r} cx="240" cy="130" r={r} fill="none" stroke={FRAME} strokeWidth="1.4" opacity="0.5" />
      ))}

      {/*
       * The chain: two runs, each drawn the way the links travel, so one dash offset drives both.
       * The top run pulls toward the cog, the bottom returns, and neither of them changes speed.
       * Chain thickness scales with battery amps - more current = thicker chain.
       */}
      <g stroke={VOLT} strokeWidth={chainWidth} strokeLinecap="round" strokeDasharray="12 12" filter="url(#chain-glow)" opacity="0.9">
        <line x1="94" y1="120" x2="240" y2={130 - COG}>
          <animate attributeName="y1" values={ringRadius.map((r) => 138 - r).join(";")} keyTimes={KEYS} calcMode="spline" keySplines={SPLINES} dur={DUR} repeatCount="indefinite" />
          <animate attributeName="stroke-dashoffset" values={CHAIN} dur={DUR} calcMode="linear" repeatCount="indefinite" />
        </line>
        <line x1="240" y1={130 + COG} x2="94" y2="156">
          <animate attributeName="y2" values={ringRadius.map((r) => 138 + r).join(";")} keyTimes={KEYS} calcMode="spline" keySplines={SPLINES} dur={DUR} repeatCount="indefinite" />
          <animate attributeName="stroke-dashoffset" values={CHAIN} dur={DUR} calcMode="linear" repeatCount="indefinite" />
        </line>
      </g>

      <circle cx="240" cy="130" r={COG} fill="none" stroke={STEEL} strokeWidth="4" strokeDasharray="3 3" />
      <circle cx="240" cy="130" r="2.6" fill={FRAME} />

      {/* Heat glow on the sprocket from phase amps - more current = redder glow */}
      {phaseHeat > 0.1 && (
        <circle cx="94" cy="138" r={27 + sprocketGrowth + 8} fill="var(--danger)" opacity={phaseHeat * 0.3} filter="url(#chain-glow)" />
      )}

      {/* the size being climbed to, faded out as the chain arrives on it */}
      <circle cx="94" cy="138" r={27 + sprocketGrowth} fill="none" stroke={INFO} strokeWidth="1.6" strokeDasharray="4 5" opacity="0.5">
        <animate attributeName="opacity" values="0.5;0.5;0.12;0.12;0.5;0.5" keyTimes={KEYS} calcMode="spline" keySplines={SPLINES} dur={DUR} repeatCount="indefinite" />
      </circle>

      <circle cx="94" cy="138" r={18 + sprocketGrowth} fill="var(--well-deep)" stroke={isMid ? ACCENT : STEEL} strokeWidth="4" strokeDasharray="4 4">
        <animate attributeName="r" values={ringRadius.join(";")} keyTimes={KEYS} calcMode="spline" keySplines={SPLINES} dur={DUR} repeatCount="indefinite" />
      </circle>

      {/* the crank is hidden for both motor types - mid-drives have the motor doing the work, hub motors are the wheel itself */}
      <circle cx="94" cy="138" r="3.2" fill={FRAME} />

      {/* the bench line, so this sits in the same room as the other lab drawings */}
      <path d="M0 176 H320" stroke={FRAME} strokeWidth="1.6" />
    </svg>
  );
}
