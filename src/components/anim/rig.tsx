import type { ReactNode } from "react";
import type { FrameBody } from "../../data/types";
import type { SceneProps } from "./types";
import { TRACES, type FrameTrace } from "./traces";

const FRAME = "var(--line-strong)";
const STRUCT = "var(--art-2)";
const STEEL = "var(--art-3)";
const VOLT = "var(--volt)";
const CYAN = "var(--cyan)";

/**
 * Pack tint by nominal volts, so the color carries the one fact a builder must not miss:
 * how much voltage is riding along with the energy.
 */
export function packTint(volts: number): string {
  if (volts <= 48) return "var(--info)";
  if (volts <= 60) return CYAN;
  if (volts <= 76) return VOLT;
  return "var(--warn)";
}

/** The 26-inch wheel that every entry in the tire list is measured against. */
const REF_R = 44;
const REF_D = 26.2;

/** One bounce of the suspension. Travel in millimetres becomes drop in drawing units. */
const BOUNCE = "2.6s";
const KEYS = "0;0.22;0.42;0.62;1";
const SPLINES = "0.3 0 0.6 1; 0.4 0 0.5 1; 0.4 0 0.6 1; 0 0 1 1";

interface Point {
  x: number;
  y: number;
}

/**
 * Everything a body needs to place itself on the bike.
 *
 * All of it is computed from the picked parts in `BuildRig` below, so no silhouette can
 * quietly invent a dimension the arithmetic does not have.
 */
interface Geo {
  rearAxle: Point;
  frontAxle: Point;
  /** The picked tire's radius, in drawing units. */
  wheelR: number;
  ground: number;
  /** The pack: width from watt-hours, tint from volts. The body decides where it sits. */
  packW: number;
  packH: number;
  packTone: string;
  /** The controller box: width from the picked board's battery-side amps. */
  ctrlW: number;
  /** How far the sprung mass drops onto the wheels, and how far the rear end lifts. */
  drop: number;
  rearDrop: number;
  rearShock: boolean;
}

/** A tube. Round caps and joins, because every one of these is a piece of metal. */
const tube = (d: string, w: number, c = FRAME) => (
  <path d={d} stroke={c} strokeWidth={w} fill="none" strokeLinecap="round" strokeLinejoin="round" />
);

/** The battery box, wherever the body puts it. One size rule for all five shapes. */
const pack = (g: Geo, x: number, y: number) => (
  <g>
    <rect
      x={x}
      y={y}
      width={g.packW}
      height={g.packH}
      rx="4"
      fill={`color-mix(in oklab, ${g.packTone} 30%, var(--well-deep))`}
      stroke={g.packTone}
      strokeWidth="1.8"
    />
    <path
      d={`M${x + 4} ${y + g.packH / 2} h${Math.max(6, g.packW - 9)}`}
      stroke={g.packTone}
      strokeWidth="2"
      opacity="0.45"
      strokeLinecap="round"
      fill="none"
    />
  </g>
);

/**
 * The controller box, wherever the body puts it - usually under the seat, which
 * is where these frames actually carry it. Width from the board's battery-side
 * amp rating, so a 300A fardriver reads bigger than a 20A townie board.
 */
const controller = (g: Geo, x: number, y: number) => (
  <g>
    <rect
      x={x}
      y={y}
      width={g.ctrlW}
      height={11}
      rx="2.5"
      fill="color-mix(in oklab, var(--rose) 16%, var(--well-deep))"
      stroke="var(--rose)"
      strokeWidth="1.6"
    />
    {/* the row of phase wires leaving the box - the detail that says "controller" */}
    {[0, 1, 2].map((i) => (
      <path
        key={i}
        d={`M${x + 3 + i * 4} ${y + 11} v3.5`}
        stroke="var(--rose)"
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity="0.75"
        fill="none"
      />
    ))}
  </g>
);

/**
 * A crank and one pedal, for the frames that arrive with pedals.
 *
 * The mini-bike and the e-moto are drawn without it: they have a foot peg instead, which is the
 * distinction the lab warns you about, not decoration.
 */
const crank = (c: Point) => (
  <>
    <circle cx={c.x} cy={c.y} r="9" fill="none" stroke={STRUCT} strokeWidth="2.2" />
    {tube(`M${c.x} ${c.y} L${c.x - 7} ${c.y + 9}`, 3, STRUCT)}
    {tube(`M${c.x - 12} ${c.y + 9} h10`, 4, FRAME)}
  </>
);

/**
 * A point on a steering axis that always passes through the front axle.
 *
 * `rake` is how far back the bars sit per unit of height, so the head tube, the yoke and the
 * fork lowers of one body all come off the same line. Computing them separately is how a
 * fork ends up kinked in half the moment somebody picks a bigger tire.
 */
const steerAxis = (g: Geo, y: number, rake: number): Point => ({
  x: +(g.frontAxle.x - (g.frontAxle.y - y) * rake).toFixed(1),
  y: +y.toFixed(1),
});

/** A stanchion that stays with the wheel while the body drops onto it. Cyan = suspension. */
const stanchion = (g: Geo, top: Point, axle: Point, w = 6): ReactNode => (
  <>
    {tube(`M${top.x} ${top.y} L${axle.x} ${axle.y}`, w, CYAN)}
    {g.drop > 0 && (
      <circle cx={top.x + 1} cy={top.y} r="3.4" fill="none" stroke={CYAN} strokeWidth="1.6" opacity="0.7">
        <animate
          attributeName="cy"
          values={`${(top.y - g.drop).toFixed(1)};${top.y.toFixed(1)};${(top.y - g.drop * 0.6).toFixed(1)};${top.y.toFixed(1)};${(top.y - g.drop).toFixed(1)}`}
          keyTimes={KEYS}
          calcMode="spline"
          keySplines={SPLINES}
          dur={BOUNCE}
          repeatCount="indefinite"
        />
      </circle>
    )}
  </>
);

/**
 * A traced silhouette's sprung half: the photo's outline, mapped from its pixel
 * space onto the rig's axles and ground, with the wheel regions punched out by
 * the mask the matching unsprung half defines. The mask lives on the unsprung
 * side on purpose - it has to stay glued to the axles while the body drops onto
 * the wheels, so the arches read as wheel arches and not as paint moving with
 * the frame. `non-scaling-stroke` keeps the outline weight even under the map.
 */
function tracedSprung(t: FrameTrace, id: string): ReactNode {
  return (
    <g mask={`url(#${id})`}>
      <path
        d={t.d}
        transform={`matrix(${t.sx} 0 0 ${t.sy} ${t.tx} ${t.ty})`}
        fill="var(--well-deep)"
        fillRule="evenodd"
        stroke={FRAME}
        strokeWidth="2.2"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </g>
  );
}

/**
 * The unsprung half's mask definition: white shows, the two wheel circles hide.
 * Each radius is the larger of the picked wheel and the photo's own wheel, so a
 * small-tire pick cannot leave a ring of traced tire peeking around the rim.
 */
function tracedMask(g: Geo, t: FrameTrace, id: string): ReactNode {
  const rearR = Math.max(g.wheelR + 1, t.rearR + 1);
  const frontR = Math.max(g.wheelR + 1, t.frontR + 1);
  return (
    <defs>
      <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="320" height="200">
        <rect x="0" y="0" width="320" height="200" fill="white" />
        <circle cx={g.rearAxle.x} cy={g.rearAxle.y} r={rearR} fill="black" />
        <circle cx={g.frontAxle.x} cy={g.frontAxle.y} r={frontR} fill="black" />
      </mask>
    </defs>
  );
}

/* --------------------------------------------------------------------- bicycle */

/**
 * The diamond: seat tube, top tube, down tube, and the two stays that meet at the drive
 * axle. This is the shape a hub kit was designed to be bolted into.
 */
const diamondSprung = (g: Geo) => {
  const { rearAxle: ra, frontAxle: fa, wheelR: R } = g;
  const seatTop = { x: 138, y: ra.y - 52 };
  const headTop = { x: fa.x - 30, y: fa.y - 62 };
  return (
    <>
      {tube(`M${ra.x} ${ra.y} L${seatTop.x - 6} ${seatTop.y} L${headTop.x + 4} ${headTop.y + 4}`, 4.5)}
      {tube(`M${seatTop.x - 6} ${seatTop.y} L${ra.x + 30} ${ra.y - 4} L${ra.x} ${ra.y}`, 3.6)}
      {tube(`M${seatTop.x - 2} ${seatTop.y + 2} L${ra.x + 44} ${ra.y + 12}`, 4)}
      {tube(`M${headTop.x + 4} ${headTop.y + 4} L${fa.x - 2} ${fa.y - R * 0.42}`, 6, STRUCT)}
      {tube(`M${headTop.x - 12} ${headTop.y - 4} q16 -8 30 -1`, 4, STRUCT)}
      <path d={`M${seatTop.x - 12} ${seatTop.y - 2} q10 -7 20 -2 q6 3 -2 6 l-14 1 z`} fill={STRUCT} stroke={FRAME} strokeWidth="1.2" />
      {pack(g, ra.x + 42, ra.y - 26)}
      {/* the controller under the saddle, on the seat tube - the usual spot on a hardtail */}
      {controller(g, ra.x + 50, ra.y - 40)}
    </>
  );
};

const diamondUnsprung = (g: Geo) =>
  stanchion(g, { x: g.frontAxle.x - 3, y: g.frontAxle.y - g.wheelR * 0.66 }, g.frontAxle);

/**
 * The fat tire e-bike, traced from the owner's studio reference: the battery
 * case runs the length of the top tube in a long tank shroud, with high swept
 * bars and a big saddle over the rear wheel. The silhouette is the photo's own
 * outline; the pack keeps the size and volts tint it has on every other body,
 * riding inside the tank case, and the crank marks it as a pedal machine.
 */
const fatTireSprung = (g: Geo) => (
  <>
    {tracedSprung(TRACES["fat-tire"], "arch-cut-fat-tire")}
    {pack(g, 130 - g.packW / 2, 54)}
    {/* the controller under the saddle, beside the tank case that holds the pack */}
    {controller(g, 78, 58)}
    {crank({ x: 150, y: g.ground - 15 })}
  </>
);

const fatTireUnsprung = (g: Geo) => (
  <>
    {tracedMask(g, TRACES["fat-tire"], "arch-cut-fat-tire")}
    {stanchion(g, steerAxis(g, g.frontAxle.y - 60, 0.6), g.frontAxle, 7)}
  </>
);

/* ---------------------------------------------------------------- full susp */

/**
 * The full-suspension frame, traced from the owner's studio reference: the
 * photo's own outline - bars over the front triangle, a saddle behind them,
 * and a rear linkage whose gaps the evenodd holes keep open. Its front tire
 * is white-on-white like the rest of this studio set, so the front axle
 * comes from the config's manual anchor and the runtime arch cut opens the
 * wheel bay. The pack rides in the down tube, the controller under the
 * saddle, and the cyan shock overlays the traced linkage for the legend.
 */
const fullSusSprung = (g: Geo) => (
  <>
    {tracedSprung(TRACES["full-sus"], "arch-cut-full-sus")}
    {pack(g, 130 - g.packW / 2, 86)}
    {controller(g, 132, 68)}
    {/* the rear shock, drawn along the traced linkage: cyan is the legend's suspension */}
    {tube(`M${g.rearAxle.x + 52} ${g.rearAxle.y + 4} L${g.rearAxle.x + 30} ${g.rearAxle.y - g.wheelR * 0.55}`, 5, CYAN)}
    <circle cx={g.rearAxle.x + 56} cy={g.rearAxle.y + 6} r="3.6" fill="var(--well-deep)" stroke={STRUCT} strokeWidth="1.8" />
  </>
);

const fullSusUnsprung = (g: Geo) => (
  <>
    {tracedMask(g, TRACES["full-sus"], "arch-cut-full-sus")}
    {stanchion(g, steerAxis(g, g.frontAxle.y - 70, 0.36), g.frontAxle, 6)}
  </>
);

/* -------------------------------------------------------------------- moped */

/**
 * The mini-bike frame, traced from the owner's studio reference: tall swept
 * bars, twin rails, a long bench seat and small wheels. The silhouette is the
 * photo's own outline (white-studio shot, dark subject). Its front tire is
 * white-on-white and the photo is cropped past it, so the front axle comes
 * from the config's manual anchor and the runtime arch cut opens the wheel
 * bay anyway. The pack rides under the bench and the controller under the
 * seat, where a frame like this carries them. No crank: pegs, not pedals.
 */
const mopedSprung = (g: Geo) => (
  <>
    {tracedSprung(TRACES.moped, "arch-cut-moped")}
    {/* under the bench: the pack and the controller, where a mini-bike carries them */}
    {pack(g, 128 - g.packW / 2, 88)}
    {controller(g, 150, 86)}
  </>
);

const mopedUnsprung = (g: Geo) => (
  <>
    {tracedMask(g, TRACES.moped, "arch-cut-moped")}
    {/* twin sliders converging on the axle, the way the reference's fork reads */}
    {stanchion(g, steerAxis(g, g.frontAxle.y - 66, 0.14), { x: g.frontAxle.x - 2, y: g.frontAxle.y }, 5)}
    {stanchion(g, steerAxis(g, g.frontAxle.y - 66, 0.1), { x: g.frontAxle.x + 3, y: g.frontAxle.y }, 5)}
  </>
);

/* ---------------------------------------------------------------- e-moto */

/**
 * The dirt bike / e-moto, traced from the owner's studio reference: the photo's
 * own outline - compact faceted shroud, flat seat overhanging the rear axle, high
 * wide bars, twin fork stanchions. No pedals and no crank, because that is what
 * the frame's own note says.
 */
const motoSprung = (g: Geo) => {
  /* The cyan shock leaning into the swingarm pivot is an overlay: the traced
     silhouette already carries the frame, so this exists for the legend - cyan
     is the suspension - and to give the bounce a visual anchor at the rear. */
  const pivot = { x: g.rearAxle.x + 40, y: g.frontAxle.y - g.wheelR + 38 };
  return (
    <>
      {tracedSprung(TRACES.moto, "arch-cut-moto")}
      {tube(`M${pivot.x + 24} ${pivot.y - 22} L${pivot.x - 4} ${pivot.y + 2}`, 5, CYAN)}
      <circle cx={pivot.x} cy={pivot.y} r="3.4" fill="var(--well-deep)" stroke={STRUCT} strokeWidth="1.8" />
      {pack(g, 173 - g.packW / 2, 76)}
      {/* the controller under the seat, behind the shroud the pack lives in */}
      {controller(g, 100, 78)}
    </>
  );
};

const motoUnsprung = (g: Geo) => {
  const mid = steerAxis(g, g.frontAxle.y - 70, 0.55);
  return (
    <>
      {tracedMask(g, TRACES.moto, "arch-cut-moto")}
      {/* twin stanchions converging on the axle, the way an inverted fork reads */}
      {stanchion(g, { x: mid.x - 5, y: mid.y }, { x: g.frontAxle.x - 2, y: g.frontAxle.y }, 6)}
      {stanchion(g, { x: mid.x + 8, y: mid.y }, { x: g.frontAxle.x + 3, y: g.frontAxle.y }, 6)}
    </>
  );
};

/**
 * One silhouette per frame shape, keyed by the `body` a frame names in `src/data/builds.ts`.
 *
 * Typed as a `Record` over the whole union, which is the point: add a frame that names a
 * body nobody has traced and `npm run typecheck` fails instead of drawing a bicycle and
 * looking plausible. The drawing is the only place a builder can see the frame they picked.
 *
 * The shapes are traced from the owner's studio reference photos by
 * scripts/trace-frames.ps1 - threshold, components, boundary walk, simplify -
 * so each silhouette is the photo's own outline, mapped onto the rig's axles.
 * The diamond and full-suspension bodies are still drawn by hand; their
 * silhouettes are ordinary bicycles and the hand is quicker than the camera.
 */
const BODIES: Record<FrameBody, { sprung: (g: Geo) => ReactNode; unsprung: (g: Geo) => ReactNode }> = {
  diamond: { sprung: diamondSprung, unsprung: diamondUnsprung },
  "fat-tire": { sprung: fatTireSprung, unsprung: fatTireUnsprung },
  "full-sus": { sprung: fullSusSprung, unsprung: fullSusUnsprung },
  moped: { sprung: mopedSprung, unsprung: mopedUnsprung },
  moto: { sprung: motoSprung, unsprung: motoUnsprung },
};

/**
 * What the build lab draws, from the parts on the list.
 *
 * Every dimension here is a picked number, which is the point: the wheel is the tire you
 * chose, the box is the pack you chose, the glow is the motor you chose, the amount the
 * frame drops onto the wheels is the travel you chose, and the shape of the body is the
 * frame you chose. Nothing in the drawing is decoration for its own sake, so when a pick
 * changes the picture has to change with it.
 *
 * A body is drawn in two halves. `sprung` rides inside the bouncing group - frame, seat,
 * bars, pack. `unsprung` stays with the wheel - fork lowers, fenders - which is what makes
 * travel read as the body moving rather than the whole bike jumping.
 *
 * The colors are a legend rather than an aesthetic. Five chips under the drawing name
 * what each one stands for, and the pack's tint is its *volts*, not its quality - a
 * 96V pack is not a better pack, it is a more dangerous one.
 *
 * The bounce is one 2.6s cycle: the frame drops onto the wheels by the picked travel,
 * recovers partway, drops again, and returns to exactly the frame it started from.
 */
export function BuildRig({ label, rig }: SceneProps) {
  const r = rig;
  const wheelR = r ? Math.max(30, Math.min(52, (r.tireDiameterIn / REF_D) * REF_R)) : REF_R;
  const ground = 182;
  const rearAxle = { x: 86, y: ground - wheelR };
  const frontAxle = { x: 244, y: ground - wheelR };
  /* Travel in mm, in drawing units: 200 mm of fork takes the frame about 13 units down. */
  const drop = r ? Math.min(13, (r.travelMm / 200) * 13) : 0;
  const rearDrop = r ? Math.min(11, (r.rearTravelMm / 200) * 11) : 0;
  const bounce = drop > 0 || rearDrop > 0;
  /* The box: width from watt-hours, so a 500Wh pack is visibly smaller than a 2.5 kWh one. */
  const packW = r ? Math.max(15, Math.min(52, 12 + Math.sqrt(Math.max(0, r.wattHours)) / 3.2)) : 24;
  const packTone = r ? packTint(r.volts) : CYAN;
  /* The controller: width from the picked board's battery-side amps - a 300A
     fardriver reads bigger than the 20A board on a townie bike. */
  const ctrlW = r ? Math.max(14, Math.min(30, 12 + (r.controllerAmps ?? 30) / 8)) : 20;
  /* The hub: opacity and radius both from the rating, because a bigger motor is a hotter one. */
  const hubGlow = r ? Math.max(0.22, Math.min(0.95, r.motorWatts / 9000)) : 0.3;
  const hubR = r ? Math.max(9, Math.min(17, 8 + r.motorWatts / 900)) : 11;

  const g: Geo = {
    rearAxle,
    frontAxle,
    wheelR,
    ground,
    packW,
    packH: 20,
    packTone,
    ctrlW,
    drop,
    rearDrop,
    rearShock: r?.rearShock ?? false,
  };
  const body = BODIES[r ? r.body : "diamond"];

  return (
    <svg viewBox="0 0 320 200" role="img" aria-label={label}>
      <title>{label}</title>
      <path d={`M0 ${ground} H320`} stroke={FRAME} strokeWidth="1.6" />
      <ellipse cx={(rearAxle.x + frontAxle.x) / 2} cy={ground + 4} rx={wheelR * 3.1} ry="5" fill="rgb(0 0 0 / 0.35)" />

      {/* wheels: the picked tire's diameter, knobby in proportion to how wide it looks */}
      {[rearAxle, frontAxle].map((a, i) => (
        <g key={i} className="vw-spin" style={{ animationDuration: `${1 + i * 0.28}s` }}>
          <circle cx={a.x} cy={a.y} r={wheelR} fill="none" stroke={STEEL} strokeWidth={i === 0 ? 8 : 7} />
          <circle cx={a.x} cy={a.y} r={wheelR} fill="none" stroke={STRUCT} strokeWidth={i === 0 ? 8 : 7} strokeDasharray={`${wheelR * 0.42} ${wheelR * 0.42}`} />
          <circle cx={a.x} cy={a.y} r={wheelR - 7} fill="none" stroke={STRUCT} strokeWidth="1.6" />
          {[0, 60, 120].map((deg) => {
            const rad = (deg * Math.PI) / 180;
            return (
              <line
                key={deg}
                x1={a.x - Math.cos(rad) * (wheelR - 9)}
                y1={a.y - Math.sin(rad) * (wheelR - 9)}
                x2={a.x + Math.cos(rad) * (wheelR - 9)}
                y2={a.y + Math.sin(rad) * (wheelR - 9)}
                stroke={STRUCT}
                strokeWidth="1.4"
                opacity="0.8"
              />
            );
          })}
        </g>
      ))}

      {/*
        The sprung mass: frame, battery, bars and the fork's uppers. It drops onto the
        wheels by the travel that was picked, which is why the whole group carries the
        animation instead of each part bouncing on its own clock.
      */}
      <g>
        {bounce && (
          <animateTransform
            attributeName="transform"
            type="translate"
            values={`0 0; 0 ${drop.toFixed(1)}; 0 ${(drop * 0.35).toFixed(1)}; 0 ${drop.toFixed(1)}; 0 0`}
            keyTimes={KEYS}
            calcMode="spline"
            keySplines={SPLINES}
            dur={BOUNCE}
            repeatCount="indefinite"
          />
        )}
        {body.sprung(g)}
      </g>

      {body.unsprung(g)}

      {/* the drive hub: a glow whose size and heat both come from the motor's rating */}
      <circle cx={rearAxle.x} cy={rearAxle.y} r={hubR + 7} fill={VOLT} opacity={hubGlow * 0.22} />
      <circle cx={rearAxle.x} cy={rearAxle.y} r={hubR} fill="var(--well-deep)" stroke={VOLT} strokeWidth="2.6" opacity={0.5 + hubGlow * 0.5}>
        {hubGlow > 0.55 && (
          <animate attributeName="stroke-width" values="2.6;4.2;2.6" dur="1.7s" repeatCount="indefinite" calcMode="spline" keySplines="0.4 0 0.6 1; 0.4 0 0.6 1" />
        )}
      </circle>
      <circle cx={rearAxle.x} cy={rearAxle.y} r="3.2" fill={VOLT} />
      <circle cx={frontAxle.x} cy={frontAxle.y} r="3.2" fill={STEEL} />
    </svg>
  );
}
