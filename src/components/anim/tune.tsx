import type { CSSProperties } from "react";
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
 * honestly. The wheel turns at a steady rate, so the chain travels at a steady speed - the cog did
 * not change, and chain speed is the cog's circumference times wheel rpm. The
 * front is what changes: a ring half again as wide has to pull that same chain with a crank turning
 * slower, and a slower crank at the same road speed is exactly what a taller gear is. Nobody is
 * pedalling harder here; the pedals just get further between.
 *
 * Two families of clocks. The rolling pair - the wheel at a linear 1440 degrees and the chain over
 * thirteen dash periods - share one duration, because a wheel and a chain timed apart visibly slip;
 * that duration is what the throttle grip in the lab panel shortens. The ring gesture runs on the
 * master 4s loop so the gearing change keeps its own readable pace. The crank carries the argument,
 * so its rate is not eased - it is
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
const CHAIN_TRAVEL = { "--amp-march-to": "-312" } as CSSProperties;

const orbit = (deg: number, pivot: string) => `${deg} ${pivot}`;
const angles = (list: number[], pivot: string) => list.map((d) => orbit(d, pivot)).join(";");
/** Spokes, so the wheel's steady rate is the one thing the eye can lock onto. */
const SPOKES = [0, 72, 144, 216, 288];

/**
 * How much the sprocket grows per 0.1 of ratio change. The outer ring radius scales with this,
 * so a taller gear visibly fills more of the drawing.
 */
const SPROCKET_GROWTH_PER_TENTH = 3;

export function TuneGears({ label, motorKind, sprocketRatio, tireTexture, tireDiameterIn, batteryAmps, phaseAmps, weightLb, speedMph, throttleSpin }: SceneProps & { motorKind?: "hub-dd" | "hub-geared" | "mid"; sprocketRatio?: number; tireTexture?: string; tireDiameterIn?: number; batteryAmps?: number; phaseAmps?: number; weightLb?: number; speedMph?: number }) {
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

  /**
   * How fast the roller turns, and the one thing the floating throttle grip changes about it: more
   * twist, faster wheel. The chain's travel is timed off the same figure because chain speed is the
   * cog's circumference times wheel rpm - let the two drift apart and the chain visibly slips.
   * It never parks, because the dyno is holding the speed the dial reads; a still wheel under a live
   * number would be the drawing contradicting the figure.
   */
  const rollDur = 4 - Math.min(3, (throttleSpin ?? 0) / 34);

  return (
    <svg
      viewBox="0 0 320 200"
      role="img"
      aria-label={label}
      data-scene="1"
      focusable="false"
    >
      <title>{label}</title>
      <defs>
        <GlowFilter id="chain-glow" stdDeviation={2} />
      </defs>

      {/*
        Dyno speed readout, from the reader's own settings. The trace under it used to
        morph on a 4s loop - a live-data squiggle drawn beside a number that is not
        moving, which is the worst kind of decoration on a page whose whole argument is
        that its figures are measured. The line now says what it is: the shape of a
        pull, drawn once, at the speed the dial reads.
      */}
      <g opacity="0.35">
        <rect x="10" y="10" width="100" height="60" rx="3" fill="none" stroke={CYAN} strokeWidth="1.5" />
        <text x="60" y="30" textAnchor="middle" fill={CYAN} fontSize="8" fontFamily="var(--font-mono)">MPH</text>
        <text x="60" y="50" textAnchor="middle" fill={CYAN} fontSize="16" fontFamily="var(--font-mono)" fontWeight="bold">{speedMph !== undefined ? speedMph.toFixed(1) : "50"}</text>
        <path d="M15 55 Q25 52 35 54 T55 51 T75 53 T95 52" fill="none" stroke={CYAN} strokeWidth="1" opacity="0.6" />
      </g>

      {/*
        Hand on the grip. A twist grip turns about the bar's own axis, so nothing here tips over -
        what moves is the tread line under the hand, which is how that rotation reads from this
        side. Its travel is two whole dash periods, so the loop has no seam.

        The three travelling dashes in this drawing (grip tread, both chain runs) are a CSS class
        rather than `<animate attributeName="stroke-dashoffset">`. A dash period is paint-only work
        either way, but the SMIL form writes an attribute on the element every frame, and the class
        form is the one the motion switches in `motion.css` can reach without a JS call. The
        radius legs below stay SMIL: they are one demonstration on one 4s master clock, and moving
        a single leg to another engine would desynchronise the gear change it is describing.
      */}
      <g transform="translate(280, 80)">
        {/* Throttle grip */}
        <rect x="-3" y="-15" width="6" height="30" rx="3" fill={STRUCT} stroke={FRAME} strokeWidth="1.5" />
        <path
          d="M0 -13 V13"
          stroke={FRAME}
          strokeWidth="1.2"
          opacity="0.7"
          strokeDasharray="3 3"
          className="amp-march"
          style={{ "--amp-march-to": "-12", "--amp-march-dur": `${rollDur}s` } as CSSProperties}
        />
        {/* Hand */}
        <ellipse cx="0" cy="-5" rx="8" ry="12" fill={STEEL} opacity="0.6" />
        <path d="M-6 -10 Q0 -15 6 -10" fill="none" stroke={FRAME} strokeWidth="1.5" />
      </g>

      {/* the wheel, rolling on the grip in the floating sticker - the chain's travel shares its clock */}
      <g transform={`translate(0, ${weightDrop})`}>
        {/* additive="sum" because a plain animateTransform replaces the transform attribute:
            without it the spin works and the ride height the group was positioned at does not. */}
        <animateTransform attributeName="transform" type="rotate" values={angles(TURN, HUB)} dur={`${rollDur}s`} calcMode="linear" repeatCount="indefinite" additive="sum" />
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
       * The chain: two runs, each drawn the way the links travel, so one dash offset drives
       * both. The top run pulls toward the cog, the bottom returns, and neither of them
       * changes speed. Chain thickness scales with battery amps - more current = thicker
       * chain.
       *
       * This group lost its `filter="url(#chain-glow)"`. A Gaussian blur over a shape whose
       * dash offset changes every frame re-runs the filter over the whole 300-unit bounding
       * box on every frame, which is the single most expensive thing any scene here did, and
       * it was doing it for a part that is not hot: `lighting.tsx` reserves the glow for the
       * places where the number behind it is a temperature. The dashes read as links without
       * help. The filter stays for the sprocket heat below, which is a temperature and is
       * static.
       */}
      <g stroke={VOLT} strokeWidth={chainWidth} strokeLinecap="round" strokeDasharray="12 12" opacity="0.9">
        <line
          x1="94"
          y1="120"
          x2="240"
          y2={130 - COG}
          className="amp-march"
          style={{ ...CHAIN_TRAVEL, "--amp-march-dur": `${rollDur}s` } as CSSProperties}
        >
          <animate attributeName="y1" values={ringRadius.map((r) => 138 - r).join(";")} keyTimes={KEYS} calcMode="spline" keySplines={SPLINES} dur={DUR} repeatCount="indefinite" />
        </line>
        <line
          x1="240"
          y1={130 + COG}
          x2="94"
          y2="156"
          className="amp-march"
          style={{ ...CHAIN_TRAVEL, "--amp-march-dur": `${rollDur}s` } as CSSProperties}
        >
          <animate attributeName="y2" values={ringRadius.map((r) => 138 + r).join(";")} keyTimes={KEYS} calcMode="spline" keySplines={SPLINES} dur={DUR} repeatCount="indefinite" />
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
      <path d="M0 176 H320" stroke={FRAME} strokeWidth="1.5" data-hairline="1" />
    </svg>
  );
}
