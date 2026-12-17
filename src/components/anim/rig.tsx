import { useEffect, type CSSProperties, type ReactNode } from "react";
import type { FrameBody } from "../../data/types";
import type { BuildRigSpec, SceneProps } from "./types";
import { TRACES, type FrameTrace } from "./traces";
import { GlowFilter } from "./lighting";
import { useReplay } from "./kit";

const FRAME = "var(--line-strong)";
const STRUCT = "var(--art-2)";
const STEEL = "var(--art-3)";
const VOLT = "var(--volt)";
const CYAN = "var(--cyan)";
const INFO = "var(--info)";
const DANGER = "var(--danger)";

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

/**
 * The bike a lab draws when the reader has picked nothing yet: the moped build the labs quote
 * prices against. The tuning and speed labs have no parts list of their own, so their throttle
 * grip rolls this machine.
 */
export const STOCK_RIG: BuildRigSpec = {
  body: "moto",
  tireDiameterIn: 26,
  wattHours: 600,
  volts: 48,
  motorWatts: 750,
  travelMm: 80,
  rearTravelMm: 60,
  rearShock: true,
  controllerAmps: 25,
};

/**
 * The frame dropping onto its suspension, and settling. One hit, one settle, then it holds:
 * a bike drawn permanently mid-bounce cannot be read as a bike at rest, and the rest position
 * is where every other number in this drawing is measured from.
 */
const BOUNCE = "1.7s";
const KEYS = "0;0.26;0.52;0.76;1";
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
  /** Front wheel radius, for e-motos with different front/rear sizes. */
  frontWheelR: number;
  ground: number;
  /** Frame tilt in degrees, for e-motos with ≥2" wheel size difference. */
  frameTilt: number;
  /** The pack: width from watt-hours, tint from volts. The body decides where it sits. */
  packW: number;
  packH: number;
  packTone: string;
  /** The controller box: width from the picked board's battery-side amps. */
  ctrlW: number;
  /** How far the sprung mass drops onto the wheels, and how far the rear end lifts. */
  drop: number;
  rearDrop: number;
  /**
   * Where the frame actually rests: a third of the picked travel. The settle animation ends here
   * and the drawing's own transform starts here, so a stilled rig shows the bike at rest rather
   * than caught mid-air at full extension.
   */
  sag: number;
  rearShock: boolean;
  /** Shunt modding: controller heat glow intensity. */
  shunt: number;
  /** Motor watts for battery discharge rate calculation. */
  motorWatts?: number;
  /** Where a mid-drive sits: the bottom bracket on a pedal frame, the swingarm pivot on an e-moto. */
  drive: Point;
  /** Which motor the drawing shows, so the glow and the cooling go where the motor is. */
  motorKind: "hub" | "mid";
  /** Weight reduction: how much to visually strip (0-30 lb). */
  weight?: number;
  /** Cooling level for water cooling visuals. */
  coolingLevel?: number;
  /** Aero level for wind arrow visuals. */
  aeroLevel?: number;
}

/** A tube. Round caps and joins, because every one of these is a piece of metal. */
const tube = (d: string, w: number, c = FRAME) => (
  <path d={d} stroke={c} strokeWidth={w} fill="none" strokeLinecap="round" strokeLinejoin="round" />
);

/**
 * The battery box, wherever the body puts it. One size rule for all five shapes.
 * Color shifts toward red when discharge rate is high (motor watts / pack capacity).
 */
const pack = (g: Geo, x: number, y: number, motorWatts?: number) => {
  const dischargeRate = motorWatts ? Math.min(1, motorWatts / Math.max(100, g.packW * 25)) : 0;
  const packColor = dischargeRate > 0.3
    ? `color-mix(in oklab, ${DANGER} ${dischargeRate * 40}%, ${g.packTone})`
    : g.packTone;
  return (
    <g>
      <rect
        x={x}
        y={y}
        width={g.packW}
        height={g.packH}
        rx="4"
        fill={`color-mix(in oklab, ${packColor} 30%, var(--well-deep))`}
        stroke={packColor}
        strokeWidth="1.8"
      />
      <path
        d={`M${x + 4} ${y + g.packH / 2} h${Math.max(6, g.packW - 9)}`}
        stroke={packColor}
        strokeWidth="2"
        opacity="0.45"
        strokeLinecap="round"
        fill="none"
      />
      {/* Heat glow when discharge rate is high */}
      {dischargeRate > 0.4 && (
        <rect
          x={x - 1}
          y={y - 1}
          width={g.packW + 2}
          height={g.packH + 2}
          rx="5"
          fill={DANGER}
          opacity={dischargeRate * 0.25}
          filter="url(#hub-glow)"
        />
      )}
    </g>
  );
};

/**
 * The controller box, wherever the body puts it - usually under the seat, which
 * is where these frames actually carry it. Width from the board's battery-side
 * amp rating, so a 300A fardriver reads bigger than a 20A townie board.
 * Color shifts from rose to red when shunt modding pushes more current.
 */
const controller = (g: Geo, x: number, y: number) => {
  const heatIntensity = g.shunt / 100;
  const baseColor = "var(--rose)";
  const hotColor = DANGER;
  const fillColor = heatIntensity > 0.1
    ? `color-mix(in oklab, ${hotColor} ${heatIntensity * 60}%, color-mix(in oklab, ${baseColor} 16%, var(--well-deep)))`
    : "color-mix(in oklab, var(--rose) 16%, var(--well-deep))";
  const strokeColor = heatIntensity > 0.1
    ? `color-mix(in oklab, ${hotColor} ${heatIntensity * 80}%, ${baseColor})`
    : baseColor;
  return (
    <g>
      <rect
        x={x}
        y={y}
        width={g.ctrlW}
        height={11}
        rx="2.5"
        fill={fillColor}
        stroke={strokeColor}
        strokeWidth="1.6"
      />
      {/* Heat glow when shunt modding pushes more current through the MOSFETs. */}
      {g.shunt > 0 && (
        <rect
          x={x - 2}
          y={y - 2}
          width={g.ctrlW + 4}
          height={15}
          rx="4"
          fill={hotColor}
          opacity={heatIntensity * 0.5}
          filter="url(#hub-glow)"
        />
      )}
      {/* the row of phase wires leaving the box - the detail that says "controller" */}
      {[0, 1, 2].map((i) => (
        <path
          key={i}
          d={`M${x + 3 + i * 4} ${y + 11} v3.5`}
          stroke={strokeColor}
          strokeWidth="1.4"
          strokeLinecap="round"
          opacity="0.75"
          fill="none"
        />
      ))}
    </g>
  );
};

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
 * A mid-drive: the motor at the bottom bracket or swingarm pivot, a chainring on its
 * output shaft, a sprocket on the rear axle, and a chain between the two.
 *
 * This is the whole difference the drawing exists to show. A hub motor *is* the wheel,
 * so it is drawn as a glowing circle on the axle; a mid-drive is a box in the middle
 * of the frame that drags the same wheel round with a chain, so the axle keeps a plain
 * steel sprocket and the glow moves to where the motor actually sits. The casing is
 * sized by its rating exactly as the hub is. The sprockets are drawn in proportion to
 * the casing and are not a gearing claim - `tune.tsx` is where a ratio is drawn to scale.
 */
const midDrive = (g: Geo, watts: number, tone: string, glow: number, rolling: boolean) => {
  const c = g.drive;
  const casingR = Math.max(9, Math.min(17, 8 + watts / 900));
  /* A real chainring is wider than the motor is, which is what makes the two read apart. */
  const ringR = casingR * 1.25;
  const cogR = Math.max(3.5, ringR * 0.4);
  const dx = g.rearAxle.x - c.x;
  const dy = g.rearAxle.y - c.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const run = (sign: number) =>
    `M${(c.x + nx * ringR * sign).toFixed(1)} ${(c.y + ny * ringR * sign).toFixed(1)} L${(
      g.rearAxle.x + nx * cogR * sign
    ).toFixed(1)} ${(g.rearAxle.y + ny * cogR * sign).toFixed(1)}`;
  return (
    <g>
      {/* the two chain runs, travelling toward the rear wheel */}
      {[1, -1].map((sign) => (
        <path
          key={sign}
          d={run(sign)}
          stroke={STEEL}
          strokeWidth="1.5"
          strokeDasharray="2.4 1.6"
          fill="none"
          strokeLinecap="round"
          /*
           * Chain links are a dash pattern, so the only honest motion available is the
           * pattern travelling - and it travels exactly one period (2.4 + 1.6) per cycle,
           * which is why the loop has no step in it. Gated on the wheels actually turning:
           * a parked bike with a creeping chain is the drawing disagreeing with the throttle.
           */
          className={rolling ? "amp-march" : undefined}
          style={{ "--amp-march-to": "4", "--amp-march-dur": "0.45s" } as CSSProperties}
        />
      ))}
      {/* the rear sprocket: plain steel, because nothing electrical lives on the axle */}
      <circle cx={g.rearAxle.x} cy={g.rearAxle.y} r={cogR} fill="var(--well-deep)" stroke={STEEL} strokeWidth="1.6" />
      {/* the chainring, toothed, behind the casing so the motor reads as its hub */}
      <circle cx={c.x} cy={c.y} r={ringR} fill="none" stroke={STEEL} strokeWidth="2.2" strokeDasharray="1.7 1.3" />
      {/* the motor casing, sized and heated by its rating exactly as the hub is */}
      <circle cx={c.x} cy={c.y} r={casingR + 9} fill={tone} opacity={glow * 0.28} filter="url(#hub-glow)" />
      <circle
        cx={c.x}
        cy={c.y}
        r={casingR}
        fill="var(--well-deep)"
        stroke={tone}
        strokeWidth={(2.2 + glow * 1.6).toFixed(2)}
        opacity={0.5 + glow * 0.5}
      />
      <circle cx={c.x} cy={c.y} r="3.2" fill={tone} />
    </g>
  );
};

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

/**
 * A stanchion that stays with the wheel while the body drops onto it. Cyan = suspension.
 *
 * The wiper ring used to ride a 2.6s loop up and down the tube. It is a *seal*, so it lives at
 * the top of the lowers and stays there; the only travel worth drawing is the stanchion sliding
 * through it, which the sprung half does by moving itself.
 */
const stanchion = (g: Geo, top: Point, axle: Point, w = 6): ReactNode => (
  <>
    {tube(`M${top.x} ${top.y} L${axle.x} ${axle.y}`, w, CYAN)}
    {g.drop > 0 && (
      <g>
        {/* the seal line, and above it the length of stanchion the picked travel exposes */}
        <path
          d={`M${top.x - 5.5} ${top.y + 1} h11`}
          stroke={CYAN}
          strokeWidth="2.2"
          strokeLinecap="round"
          opacity="0.85"
        />
        <circle cx={top.x + 1} cy={top.y - g.sag} r="3.4" fill="none" stroke={CYAN} strokeWidth="1.6" opacity="0.7" />
      </g>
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

/**
 * The e-moto's bodywork is the owner's picture, painted through a mask, the way the home hero
 * paints it. The numbers are `hero.tsx`'s: the same PNG in the same 320x200 space, with the two
 * tire centres it was checked against there.
 *
 * This replaces a traced outline of the same picture for the moto body, and the outline is the
 * reason the lab's bike stopped reading as a dirt bike: on this art the detail *is* the gaps -
 * engine, plastics, fork legs - so contouring it keeps the silhouette and throws the machine away.
 */
const PIC = { x: 42.6, y: 13.4, size: 226.8, rear: 88, front: 222, cy: 147, tireR: 33.8, ground: 175.8 };

/**
 * Where the picture lands: one uniform scale that puts its own two hubs on the rig's two axles, and
 * its rear hub at the rear axle's height.
 *
 * Uniform rather than one scale per axis, because that is what the traced bodies do and what
 * `hero.tsx` does with this same art. The rig's wheelbase is fixed and the picked tire is not, so a
 * picture stretched to meet both would be squashed or pulled by however far the reader moves the
 * wheel size - and a squashed drawing stops being the drawing. When the picked tire is bigger than
 * the art's own, the arch cut below grows to cover the difference instead of the art changing shape.
 */
const picMap = (g: Geo) => {
  const s = (g.frontAxle.x - g.rearAxle.x) / (PIC.front - PIC.rear);
  return { s, tx: g.rearAxle.x - PIC.rear * s, ty: g.rearAxle.y - PIC.cy * s };
};

/** The sprung half, painted. See `pictureMask` for what the paint is allowed to cover. */
function pictureSprung(g: Geo, id: string): ReactNode {
  const m = picMap(g);
  return (
    <g transform={`matrix(${m.s} 0 0 ${m.s} ${m.tx} ${m.ty})`}>
      <rect x={PIC.x} y={PIC.y} width={PIC.size} height={PIC.size} fill={STRUCT} mask={`url(#${id})`} />
    </g>
  );
}

/**
 * White ink paints and black cuts, so the picture's own gaps arrive as gaps.
 *
 * Both tires are cut out because the wheels are drawn, and a drawn wheel has to be able to turn. The
 * cut is the larger of the art's own tire and the wheel the reader picked, which is the same floor
 * `tracedMask` uses: a fat tire must not leave a ring of the picture's tire peeking around the rim,
 * and a small one must not widen the arch into the swingarm.
 *
 * Everything under the picture's own ground line goes too - that drop shadow is baked into the art
 * and would otherwise land wherever the rig's ground happens to be.
 *
 * The mask runs in the referencing group's space, so these radii are divided back out to the
 * picture's own numbers.
 */
function pictureMask(g: Geo, id: string): ReactNode {
  const m = picMap(g);
  const arch = (r: number) => (Math.max(r + 1, PIC.tireR * m.s) / m.s).toFixed(2);
  return (
    <defs>
      <mask id={id}>
        <image href="/img/hero-bike.png" x={PIC.x} y={PIC.y} width={PIC.size} height={PIC.size} />
        <rect x="0" y={PIC.ground} width="320" height="60" fill="black" />
        <circle cx={PIC.rear} cy={PIC.cy} r={arch(g.wheelR)} fill="black" />
        <circle cx={PIC.front} cy={PIC.cy} r={arch(g.frontWheelR)} fill="black" />
      </mask>
    </defs>
  );
}

/* --------------------------------------------------------------------- bicycle */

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
    {pack(g, 130 - g.packW / 2, 54, g.motorWatts)}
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

/* ------------------------------------------------------------------ minibike */

/**
 * The mini-bike frame, traced from the owner's studio reference: tall swept
 * bars, twin rails, a long bench seat and small wheels. The silhouette is the
 * photo's own outline (white-studio shot, dark subject). Its front tire is
 * white-on-white and the photo is cropped past it, so the front axle comes
 * from the config's manual anchor and the runtime arch cut opens the wheel
 * bay anyway. The pack rides under the bench and the controller under the
 * seat, where a frame like this carries them. No crank: pegs, not pedals.
 */
const minibikeSprung = (g: Geo) => (
  <>
    {tracedSprung(TRACES.minibike, "arch-cut-minibike")}
    {/* under the bench: the pack and the controller, where a mini-bike carries them */}
    {pack(g, 128 - g.packW / 2, 88, g.motorWatts)}
    {controller(g, 150, 86)}
  </>
);

const minibikeUnsprung = (g: Geo) => (
  <>
    {tracedMask(g, TRACES.minibike, "arch-cut-minibike")}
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
/**
 * A coil spring shock: a swirl of loops that reads as suspension at a glance.
 * Shorter than the original straight tube, with the spring coils doing the visual work.
 */
const coilShock = (top: Point, bottom: Point, w = 4) => {
  const dx = bottom.x - top.x;
  const dy = bottom.y - top.y;
  const len = Math.sqrt(dx * dx + dy * dy);
  const coils = 5;
  const coilW = 6;
  return (
    <g>
      {/* The spring coils: a zigzag that reads as a helix from the side */}
      <path
        d={Array.from({ length: coils * 2 }, (_, i) => {
          const t = i / (coils * 2);
          const x = top.x + dx * t + (i % 2 === 0 ? -coilW : coilW) * (dy / len);
          const y = top.y + dy * t - (i % 2 === 0 ? -coilW : coilW) * (dx / len);
          return `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
        }).join(" ")}
        stroke={CYAN}
        strokeWidth={w}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* The shock body: a thicker line through the center */}
      {tube(`M${top.x} ${top.y} L${bottom.x} ${bottom.y}`, w + 1, STRUCT)}
    </g>
  );
};

const motoSprung = (g: Geo) => {
  /* The cyan coil shock leaning into the swingarm pivot is an overlay: the picture already shows
     the shock, so this exists for the legend - cyan is the suspension - and to give the bounce a
     visual anchor at the rear. */
  const pivot = { x: g.rearAxle.x + 35, y: g.frontAxle.y - g.wheelR + 35 };
  const shockTop = { x: pivot.x + 3, y: pivot.y - 28 };
  const shockBottom = { x: pivot.x, y: pivot.y + 2 };
  return (
    <>
      {pictureSprung(g, "rig-bike-pic")}
      {coilShock(shockTop, shockBottom, 3.5)}
      <circle cx={pivot.x} cy={pivot.y} r="3.4" fill="var(--well-deep)" stroke={STRUCT} strokeWidth="1.8" />
      {pack(g, 173 - g.packW / 2, 76, g.motorWatts)}
      {/* the controller under the seat, behind the shroud the pack lives in */}
      {controller(g, 100, 78)}
    </>
  );
};

const motoUnsprung = (g: Geo) => {
  /*
   * No drawn stanchions here, unlike the traced version: the picture carries its own fork, and two
   * forks one inside the other is the mess the owner pointed at. The travel still reads because the
   * whole body drops onto the axles while the wheels stay put.
   */
  return pictureMask(g, "rig-bike-pic");
};

/**
 * One silhouette per frame shape, keyed by the `body` a frame names in `src/data/builds.ts`.
 *
 * Typed as a `Record` over the whole union, which is the point: add a frame that names a
 * body nobody has traced and `npm run typecheck` fails instead of drawing a bicycle and
 * looking plausible. The drawing is the only place a builder can see the frame they picked.
 *
 * The two pedal frames are the owner's studio reference photos, traced into outlines and mapped
 * onto the rig's own axles, so each silhouette is the photo's outline rather than a generic bike.
 * The outlines live in `traces.ts`; the script that produced them was retired with the fairing
 * pass, so a re-trace starts from git history, not from a command in this repo.
 *
 * The e-moto is not traced. It is the hero's picture painted through a mask, because a dirt bike
 * is mostly gaps - engine, plastics, fork legs - and an outline of it keeps the contour and loses
 * the machine.
 */
const BODIES: Record<FrameBody, { sprung: (g: Geo) => ReactNode; unsprung: (g: Geo) => ReactNode }> = {
  "fat-tire": { sprung: fatTireSprung, unsprung: fatTireUnsprung },
  minibike: { sprung: minibikeSprung, unsprung: minibikeUnsprung },
  moto: { sprung: motoSprung, unsprung: motoUnsprung },
};

/**
 * A scrolling band that survives its own loop.
 *
 * The scenery repeats every `step`, so the travel has to be a whole number of steps and the
 * strip has to be drawn one travel longer than the 320-wide picture. Miss either and the band
 * does not loop: the right hand side empties out as it scrolls, then every tree pops back to
 * where it started when the animation restarts.
 */
const band = (step: number, travel: number) =>
  Array.from({ length: Math.ceil((320 + travel) / step) + 1 }, (_, i) => i * step);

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
 * The bounce is one 1.7s settle, fired when the rig is actually on screen: the frame drops
 * onto the wheels by the picked travel, recovers partway, drops smaller, and comes to rest on
 * the pose every measurement in the drawing is taken from. Fired from `useReplay` rather than
 * looping, so a reader who changes the travel slider sees the new travel instead of waiting to
 * catch the right phase of a permanent bounce.
 */
export function BuildRig({ label, rig }: SceneProps) {
  const r = rig;
  const { host, replay } = useReplay();
  const wheelR = r ? Math.max(30, Math.min(52, (r.tireDiameterIn / REF_D) * REF_R)) : REF_R;
  const frontWheelR = r?.frontTireDiameterIn
    ? Math.max(20, Math.min(52, (r.frontTireDiameterIn / REF_D) * REF_R))
    : wheelR;
  const ground = 182;
  const rearAxle = { x: 86, y: ground - wheelR };
  const frontAxle = { x: 244, y: ground - frontWheelR };
  // Frame tilt when wheel size difference is ≥2" (about 13 drawing units)
  const wheelDiff = r?.frontTireDiameterIn ? r.tireDiameterIn - r.frontTireDiameterIn : 0;
  const frameTilt = Math.abs(wheelDiff) >= 2 ? (wheelDiff > 0 ? -3 : 3) : 0;
  /*
   * Whether the throttle grip in the lab panel has this bike rolling at all. A drawing with no grip
   * attached always rolls, because it is a picture of a build rather than a ride; a grip at zero
   * means parked, and a parked bike neither turns its wheels nor bounces down the road.
   */
  const spinPct = r?.spin;
  const spinning = spinPct === undefined || spinPct > 0;
  /* Travel in mm, in drawing units: 200 mm of fork takes the frame about 13 units down. */
  const drop = r ? Math.min(13, (r.travelMm / 200) * 13) : 0;
  const rearDrop = r ? Math.min(11, (r.rearTravelMm / 200) * 11) : 0;
  /* Where the fork actually sits under a rider: a third of that travel. The bounce cycle
     bottoms out at `drop` and passes through this on its way, so a stilled rig shows the
     bike at rest rather than hanging at full extension. */
  const sag = drop / 3;
  const bounce = spinning && (drop > 0 || rearDrop > 0);

  /*
   * The settle re-fires when the travel that produced it changes, which is the only moment a
   * reader has reason to watch for it again. Without this, moving the fork slider from 80 mm to
   * 160 mm quietly redraws a bigger drop with nothing ever demonstrating it.
   */
  useEffect(() => {
    if (bounce) replay();
  }, [drop, rearDrop, bounce, replay]);
  /* The box: width from watt-hours, so a 500Wh pack is visibly smaller than a 2.5 kWh one. */
  const packW = r ? Math.max(15, Math.min(52, 12 + Math.sqrt(Math.max(0, r.wattHours)) / 3.2)) : 24;
  const packTone = r ? packTint(r.volts) : CYAN;
  /* The controller: width from the picked board's battery-side amps - a 300A
     fardriver reads bigger than the 20A board on a townie bike. */
  const ctrlW = r ? Math.max(14, Math.min(30, 12 + (r.controllerAmps ?? 30) / 8)) : 20;
  /* The hub: opacity and radius both from the rating, because a bigger motor is a hotter one. */
  const hubGlow = r ? Math.max(0.22, Math.min(0.95, r.motorWatts / 9000)) : 0.3;
  const hubR = r ? Math.max(9, Math.min(17, 8 + r.motorWatts / 900)) : 11;
  /* Mod values: visual changes for hypothetical mods. */
  const shunt = r?.shunt ?? 0;
  const cooling = r?.cooling ?? 0;
  const aero = r?.aero ?? 0;
  const field = r?.field ?? 0;
  const batteryCooling = r?.batteryCooling ?? 0;
  const drivetrain = r?.drivetrain ?? 0;
  const weight = r?.weight ?? 0;
  /*
   * Field weakening spins the wheel faster - the motor is pushing past its voltage limit - and the
   * grip's twist sets the rate outright where there is one, since the speed it quotes already has
   * weakening folded into it.
   */
  const wheelSpinDur = (spinPct ?? field) > 0 ? Math.max(0.4, 1 - (spinPct ?? field) / 100) : 1;
  /* Battery height scales with watt-hours: base 20, max 30 (1.5x), extending downwards */
  const packH = r ? Math.min(30, 20 + (Math.sqrt(Math.max(0, r.wattHours)) - 22) / 2.5) : 20;
  const bodyId = r ? r.body : "fat-tire";
  const motorKind = r?.motorKind ?? "hub";
  /*
   * Where a mid-drive sits. On the fat tire it is the crank the frame already draws.
   * On the e-moto and the mini-bike it goes just ahead of the rear tire at about axle
   * height - which is where a swingarm-pivot motor actually hangs, and which keeps a
   * big casing from being drawn on top of the wheel it is meant to be driving.
   */
  const drive: Point =
    bodyId === "fat-tire"
      ? { x: 150, y: ground - 15 }
      : { x: rearAxle.x + wheelR + 17, y: rearAxle.y - 8 };
  /* The cooling hardware follows the motor, whichever end of the bike it is on. */
  const motorAt = motorKind === "mid" ? drive : rearAxle;
  const motorR = motorKind === "mid" ? Math.max(9, Math.min(17, 8 + (r?.motorWatts ?? 750) / 900)) : hubR;

  const g: Geo = {
    rearAxle,
    frontAxle,
    wheelR,
    frontWheelR,
    frameTilt,
    ground,
    packW,
    packH,
    packTone,
    ctrlW,
    drop,
    rearDrop,
    sag,
    rearShock: r?.rearShock ?? false,
    shunt,
    motorWatts: r?.motorWatts,
    drive,
    motorKind,
    weight: r?.weight,
    coolingLevel: cooling,
    aeroLevel: aero,
  };
  const body = BODIES[bodyId];

  return (
    <svg
      ref={host}
      viewBox="0 0 320 200"
      role="img"
      aria-label={label}
      /* The scene hooks `motion.css` keys off, declared rather than added after paint so the
         prerendered page and the hydrated one draw the same picture. */
      data-scene="1"
      focusable="false"
    >
      <title>{label}</title>
      <defs>
        <GlowFilter id="hub-glow" stdDeviation={4} />
        <linearGradient id="sky-gradient" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="var(--info)" stopOpacity="0.15" />
          <stop offset="100%" stopColor="var(--cyan)" stopOpacity="0.05" />
        </linearGradient>
      </defs>

      {/* Outdoor scene background */}
      <rect x="0" y="0" width="320" height="200" fill="url(#sky-gradient)" />
      
      {/* Sun */}
      <circle cx="280" cy="35" r="18" fill="var(--volt)" opacity="0.6" />
      <circle cx="280" cy="35" r="12" fill="var(--volt)" opacity="0.8" />
      
      {/*
        Moving scenery. This is depth, not a screensaver: the bands only travel while
        `spinning` says the wheels are, and their speeds are the actual parallax order.
        They run as CSS transforms rather than SMIL for two reasons. `animateTransform`
        writes a transform attribute on the main thread every frame for a group holding
        eleven drawn shapes, and it is invisible to `prefers-reduced-motion` and to the
        reading-aid switch, which `motion.css` reaches. `--amp-drift-x` is the band's own
        seamless wrap distance, so a loop has no seam where the pattern restarts.
      */}
      <g opacity="0.5">
        <g
          className={spinning ? "amp-drift" : undefined}
          style={{ "--amp-drift-x": "-400px", "--amp-drift-dur": "20s" } as CSSProperties}
        >
          {band(200, 400).map((x, i) => (
            <g key={`cloud-${i}`} transform={`translate(${x}, ${25 + (i % 2) * 10})`}>
              <ellipse cx="0" cy="0" rx="15" ry="8" fill="var(--line-soft)" opacity="0.7" />
              <ellipse cx="12" cy="0" rx="12" ry="7" fill="var(--line-soft)" opacity="0.7" />
              <ellipse cx="-10" cy="2" rx="10" ry="6" fill="var(--line-soft)" opacity="0.7" />
            </g>
          ))}
        </g>
      </g>

      {/* Far background trees - slow movement */}
      <g opacity="0.4">
        <g
          className={spinning ? "amp-drift" : undefined}
          style={{ "--amp-drift-x": "-320px", "--amp-drift-dur": "12s" } as CSSProperties}
        >
          {band(80, 320).map((x, i) => (
            <g key={`far-${i}`} transform={`translate(${x}, 40)`}>
              <path d={`M0 0 L-8 20 L8 20 Z`} fill="var(--art-2)" opacity="0.3" />
              <rect x="-1" y="20" width="2" height="8" fill="var(--art-3)" opacity="0.3" />
            </g>
          ))}
        </g>

        {/* Mid-ground trees - medium speed, one row per 100 units, so 300 of travel is exactly three */}
        <g
          className={spinning ? "amp-drift" : undefined}
          style={{ "--amp-drift-x": "-300px", "--amp-drift-dur": "8s" } as CSSProperties}
        >
          {band(100, 300).map((x, i) => (
            <g key={`mid-${i}`} transform={`translate(${x}, 50)`}>
              <ellipse cx="0" cy="0" rx="12" ry="18" fill="var(--art-2)" opacity="0.4" />
              <rect x="-2" y="18" width="4" height="12" fill="var(--art-3)" opacity="0.4" />
            </g>
          ))}
        </g>

        {/* Foreground bushes - fast movement */}
        <g
          className={spinning ? "amp-drift" : undefined}
          style={{ "--amp-drift-x": "-300px", "--amp-drift-dur": "5s" } as CSSProperties}
        >
          {band(60, 300).map((x, i) => (
            <ellipse key={`bush-${i}`} cx={x} cy="170" rx="8" ry="6" fill="var(--art-2)" opacity="0.5" />
          ))}
        </g>
      </g>

      {/* Detailed battery pack with individual cells */}
      <g transform={`translate(${130 - g.packW / 2}, 54)`}>
        {/* Pack outer case */}
        <rect x="0" y="0" width={g.packW} height={g.packH} rx="4" fill={`color-mix(in oklab, ${g.packTone} 20%, var(--well-deep))`} stroke={g.packTone} strokeWidth="1.5" />
        {/* Individual cells visible inside */}
        {Array.from({ length: Math.floor(g.packW / 6) }).map((_, i) => (
          <g key={i}>
            <rect x={2 + i * 6} y="3" width="5" height={g.packH - 6} rx="1" fill={`color-mix(in oklab, ${g.packTone} 40%, var(--well-deep))`} stroke={g.packTone} strokeWidth="1" opacity="0.7" />
            {/*
              Cell state of charge, held. These used to cycle 0.8 → 0.4 → 0.9 → 0.6 on a
              per-cell random period, which is the site's own banned tell: an indicator that
              pulses forever to look live, attached to a number nothing here measures. A
              still bar at the pack's own tone is what this drawing is able to say honestly -
              the pack's voltage tint and physical size are the data, and both are in the
              geometry rather than in a flicker.
            */}
            <rect x={3 + i * 6} y={g.packH - 5} width="3" height="2" fill={g.packTone} opacity="0.8" />
          </g>
        ))}
      </g>

      {/* Voltmeter probing a random cell */}
      <g transform={`translate(${130 - g.packW / 2 + 15}, 50)`}>
        {/* Voltmeter body */}
        <rect x="-8" y="-12" width="16" height="10" rx="2" fill="var(--well-deep)" stroke={VOLT} strokeWidth="1.2" />
        {/* Display */}
        <rect x="-6" y="-10" width="12" height="6" rx="1" fill={VOLT} opacity="0.3" />
        {/*
          The unit, not the reading. A "V" that faded in and out on a 1.5s loop was a
          live indicator on a drawing that is measuring nothing; the meter's own
          illuminated panel above it is the claim, and it holds.
        */}
        <text x="0" y="-6" textAnchor="middle" fill={VOLT} fontSize="5" fontFamily="var(--font-mono)">
          V
        </text>
        {/* Probe wires */}
        <path d="M-4 -2 Q-6 5 -3 8" fill="none" stroke={DANGER} strokeWidth="1" />
        <path d="M4 -2 Q6 5 3 8" fill="none" stroke={FRAME} strokeWidth="1" />
        {/* Probe tips touching cells */}
        <circle cx="-3" cy="8" r="1" fill={DANGER} />
        <circle cx="3" cy="8" r="1" fill={FRAME} />
      </g>

      {/* Phase wires from the controller to wherever the motor actually is */}
      <g opacity="0.5">
        <path d={`M${100 + g.ctrlW} 85 Q${motorAt.x - 20} ${motorAt.y - 10} ${motorAt.x - motorR} ${motorAt.y}`} fill="none" stroke={DANGER} strokeWidth="2" strokeLinecap="round" />
        <path d={`M${100 + g.ctrlW + 3} 85 Q${motorAt.x - 18} ${motorAt.y - 8} ${motorAt.x - motorR + 2} ${motorAt.y + 2}`} fill="none" stroke={VOLT} strokeWidth="2" strokeLinecap="round" />
        <path d={`M${100 + g.ctrlW + 6} 85 Q${motorAt.x - 16} ${motorAt.y - 6} ${motorAt.x - motorR + 4} ${motorAt.y + 4}`} fill="none" stroke={CYAN} strokeWidth="2" strokeLinecap="round" />
      </g>

      <path d={`M0 ${ground} H320`} stroke={FRAME} strokeWidth="1.5" data-hairline="1" />
      <ellipse cx={(rearAxle.x + frontAxle.x) / 2} cy={ground + 4} rx={wheelR * 3.1} ry="5" fill="rgb(0 0 0 / 0.45)" />

      {/* wheels: the picked tire's diameter, knobby in proportion to how wide it looks */}
      {[rearAxle, frontAxle].map((a, i) => {
        const r = i === 0 ? wheelR : frontWheelR;
        return (
          <g key={i} className={spinning ? "vw-spin" : undefined} style={{ animationDuration: `${(1 + i * 0.28) * wheelSpinDur}s` }}>
            <circle cx={a.x} cy={a.y} r={r} fill="none" stroke={STEEL} strokeWidth={i === 0 ? 8 : 7} />
            <circle cx={a.x} cy={a.y} r={r} fill="none" stroke={STRUCT} strokeWidth={i === 0 ? 8 : 7} strokeDasharray={`${r * 0.42} ${r * 0.42}`} />
            <circle cx={a.x} cy={a.y} r={r - 7} fill="none" stroke={STRUCT} strokeWidth="1.6" />
            {[0, 60, 120].map((deg) => {
              const rad = (deg * Math.PI) / 180;
              return (
                <line
                  key={deg}
                  x1={a.x - Math.cos(rad) * (r - 9)}
                  y1={a.y - Math.sin(rad) * (r - 9)}
                  x2={a.x + Math.cos(rad) * (r - 9)}
                  y2={a.y + Math.sin(rad) * (r - 9)}
                  stroke={STRUCT}
                  strokeWidth="1.4"
                  opacity="0.8"
                />
              );
            })}
          </g>
        );
      })}

      {/*
        The sprung mass: frame, battery, bars and the fork's uppers. It drops onto the
        wheels by the travel that was picked, which is why the whole group carries the
        animation instead of each part bouncing on its own clock.
      */}
      <g transform={frameTilt ? `rotate(${frameTilt} 165 140)` : undefined}>
        {bounce && (
          /*
           * One hit, one settle, then rest - which is what the note above this group has
           * always claimed the drawing shows. As `repeatCount="indefinite"` it was instead
           * re-translating the entire sprung mass (frame, bars, pack, controller) on the
           * main thread for as long as the scene was on screen, so the bike never stopped
           * being at rest long enough to be read, and every measurement drawn from its
           * geometry was measured against a moving baseline. `fill="freeze"` ends on the
           * rest value, and the base `transform` already describes that pose, so a browser
           * that never runs this draws the same bike. `additive="sum"` is load-bearing: the
           * parent's own `transform` carries the geometry tilt, and a replacing transform
           * animation would straighten the frame for the length of the settle.
           */
          <animateTransform
            attributeName="transform"
            type="translate"
            additive="sum"
            values={`0 0; 0 ${drop.toFixed(1)}; 0 ${(drop * 0.35).toFixed(1)}; 0 ${drop.toFixed(1)}; 0 0`}
            keyTimes={KEYS}
            calcMode="spline"
            keySplines={SPLINES}
            dur={BOUNCE}
            begin="indefinite"
            repeatCount="1"
            fill="freeze"
          />
        )}
        {body.sprung(g)}
      </g>

      {body.unsprung(g)}

      {/*
        The motor: a glow whose size and heat both come from the rating. A hub motor
        is the wheel itself; a mid-drive is a box in the frame that drags the same
        wheel round with a chain. Thermal: it gets redder as the watts climb or when
        field weakening is active.
      */}
      {(() => {
        const motorHeat = r ? Math.min(1, (r.motorWatts + (field ?? 0) * 50) / 9000) : 0;
        const motorTone = motorHeat > 0.3
          ? `color-mix(in oklab, ${DANGER} ${motorHeat * 60}%, ${VOLT})`
          : VOLT;
        if (motorKind === "mid") return midDrive(g, r?.motorWatts ?? 750, motorTone, hubGlow, spinning);
        return (
          <>
            <circle cx={rearAxle.x} cy={rearAxle.y} r={hubR + 9} fill={motorTone} opacity={hubGlow * 0.28 + motorHeat * 0.15} filter="url(#hub-glow)" />
            {/*
              Hub shell. Its stroke used to throb 2.6 → 4.5 → 2.6 on a 1.7s loop whenever
              the rating crossed a threshold - a forever-animation on a value the reader set
              and then stopped changing, and an animated `stroke-width` re-tessellates the
              outline every frame rather than just re-tinting it. Thickness now carries the
              rating, which is the fact the pulse was imitating, and the arrival is a single
              pass of `amp-load` on a ring behind it: the hub says once that it is energised,
              then holds.
            */}
            {hubGlow > 0.55 && (
              <circle
                className="amp-load"
                cx={rearAxle.x}
                cy={rearAxle.y}
                r={hubR + 3.5}
                fill="none"
                stroke={motorTone}
                strokeWidth="1.5"
              />
            )}
            <circle
              cx={rearAxle.x}
              cy={rearAxle.y}
              r={hubR}
              fill="var(--well-deep)"
              stroke={motorTone}
              strokeWidth={(2.2 + hubGlow * 1.6).toFixed(2)}
              opacity={0.5 + hubGlow * 0.5}
            />
            <circle cx={rearAxle.x} cy={rearAxle.y} r="3.2" fill={motorTone} />
          </>
        );
      })()}
      <circle cx={frontAxle.x} cy={frontAxle.y} r="3.2" fill={STEEL} />

      {/* Cooling fins on the motor casing - more surface area sheds more heat. */}
      {cooling > 0 && cooling < 60 && (
        <g stroke={CYAN} strokeWidth="1.4" opacity={0.4 + cooling / 200} strokeLinecap="round">
          {[-12, -6, 0, 6, 12].map((offset) => (
            <line key={offset} x1={motorAt.x + offset} y1={motorAt.y - motorR - 2} x2={motorAt.x + offset} y2={motorAt.y - motorR - 6 - cooling / 20} />
          ))}
        </g>
      )}

      {/* Water cooling: tubs of water inside the motor for high cooling levels */}
      {cooling >= 60 && (
        <g>
          {/* Water reservoirs visible inside the motor casing */}
          <circle cx={motorAt.x - 8} cy={motorAt.y} r="5" fill={`color-mix(in oklab, ${INFO} 40%, transparent)`} stroke={INFO} strokeWidth="1.2" opacity={0.6 + cooling / 200} />
          <circle cx={motorAt.x + 8} cy={motorAt.y} r="5" fill={`color-mix(in oklab, ${INFO} 40%, transparent)`} stroke={INFO} strokeWidth="1.2" opacity={0.6 + cooling / 200} />
          {/* Tubing connecting the reservoirs */}
          <path d={`M${motorAt.x - 3} ${motorAt.y} Q${motorAt.x} ${motorAt.y - 8} ${motorAt.x + 3} ${motorAt.y}`} fill="none" stroke={INFO} strokeWidth="1.4" opacity="0.5" />
          {/*
            Active coolant loop, and only while the mod is high enough to have a pump. Drawn
            as a CSS `transform` rather than an animated `cy`: moving a circle's centre
            attribute re-lays out the shape on the main thread every frame for the life of
            the scene, and it is untouchable by the motion switches. Two bubbles, one rising
            while the other falls, because a loop has a near side and a far side.
          */}
          {cooling >= 80 && (
            <>
              <circle className="amp-vent" cx={motorAt.x - 8} cy={motorAt.y} r="1.2" fill={INFO} />
              <circle
                className="amp-vent"
                style={{ "--amp-vent-dur": "2.1s" } as CSSProperties}
                cx={motorAt.x + 8}
                cy={motorAt.y + 2}
                r="1"
                fill={INFO}
              />
            </>
          )}
        </g>
      )}

      {/* Fairing/windshield for aero - a curved shield in front of the bars, more prominent */}
      {aero > 0 && (
        <path
          d={`M${frontAxle.x - 15} ${frontAxle.y - 60} Q${frontAxle.x + 10} ${frontAxle.y - 70} ${frontAxle.x + 20} ${frontAxle.y - 50}`}
          fill={`color-mix(in oklab, ${CYAN} 30%, transparent)`}
          stroke={CYAN}
          strokeWidth="2.5"
          opacity={0.5 + aero / 100}
          strokeLinecap="round"
        />
      )}

      {/*
        Aero wind arrows: the airflow the fairing is bought for. Marched in CSS, not SMIL -
        each travel is exactly two dash periods, so the loop has no seam, and as a class the
        motion switch can stop it. `aero > 0` is the state that earns the motion; a shield
        nobody fitted draws still air.
      */}
      {aero > 0 && (
        <g opacity={0.6 + aero / 100}>
          {/* Wind flow lines - smooth curves showing reduced drag */}
          <path
            d={`M${frontAxle.x + 25} ${frontAxle.y - 70} Q${frontAxle.x + 50} ${frontAxle.y - 65} ${frontAxle.x + 75} ${frontAxle.y - 60}`}
            fill="none"
            stroke={CYAN}
            strokeWidth="2"
            strokeDasharray="6 4"
            strokeLinecap="round"
            className="amp-march"
            style={{ "--amp-march-dur": "1s" } as CSSProperties}
          />
          <path
            d={`M${frontAxle.x + 20} ${frontAxle.y - 50} Q${frontAxle.x + 45} ${frontAxle.y - 48} ${frontAxle.x + 70} ${frontAxle.y - 45}`}
            fill="none"
            stroke={CYAN}
            strokeWidth="1.8"
            strokeDasharray="5 5"
            strokeLinecap="round"
            className="amp-march"
            style={{ "--amp-march-dur": "1.2s" } as CSSProperties}
          />
          <path
            d={`M${frontAxle.x + 15} ${frontAxle.y - 30} Q${frontAxle.x + 40} ${frontAxle.y - 28} ${frontAxle.x + 65} ${frontAxle.y - 25}`}
            fill="none"
            stroke={CYAN}
            strokeWidth="1.5"
            strokeDasharray="4 6"
            strokeLinecap="round"
            className="amp-march"
            style={{ "--amp-march-dur": "1.4s" } as CSSProperties}
          />
          {/* Arrow heads showing flow direction */}
          {aero >= 25 && (
            <>
              <path d={`M${frontAxle.x + 73} ${frontAxle.y - 62} l6 3 l-6 3`} fill="none" stroke={CYAN} strokeWidth="2" strokeLinecap="round" />
              <path d={`M${frontAxle.x + 68} ${frontAxle.y - 47} l6 3 l-6 3`} fill="none" stroke={CYAN} strokeWidth="1.8" strokeLinecap="round" />
              <path d={`M${frontAxle.x + 63} ${frontAxle.y - 27} l6 3 l-6 3`} fill="none" stroke={CYAN} strokeWidth="1.5" strokeLinecap="round" />
            </>
          )}
        </g>
      )}

      {/* Pack cooling elements - fins or vents on the battery case. */}
      {batteryCooling > 0 && (
        <g stroke={INFO} strokeWidth="1.2" opacity={0.5 + batteryCooling / 50} strokeLinecap="round">
          {[0, 8, 16, 24].map((offset) => (
            <line key={offset} x1={130 - g.packW / 2 + offset} y1={54 + g.packH + 2} x2={130 - g.packW / 2 + offset} y2={54 + g.packH + 5 + batteryCooling / 10} />
          ))}
        </g>
      )}

      {/* Drivetrain efficiency - the chain/belt glows brighter when well-maintained. */}
      {drivetrain > 0 && (
        <line
          x1={rearAxle.x + 15}
          y1={rearAxle.y - 5}
          x2={frontAxle.x - 15}
          y2={frontAxle.y - 5}
          stroke={VOLT}
          strokeWidth="2"
          opacity={0.3 + drivetrain / 30}
          strokeLinecap="round"
        />
      )}

      {/* Weight reduction: visual stripping of parts - more visible ghost outlines */}
      {weight > 0 && (
        <g>
          {/* At light weight (10 lb): remove mirrors and small accessories */}
          {weight >= 10 && (
            <>
              {/* Ghost outlines where removed parts were - shows they're gone */}
              <circle cx={frontAxle.x - 2} cy={frontAxle.y - 75} r="4" fill="none" stroke={STRUCT} strokeWidth="1.5" strokeDasharray="3 2" opacity="0.5" />
              <circle cx={frontAxle.x + 5} cy={frontAxle.y - 75} r="4" fill="none" stroke={STRUCT} strokeWidth="1.5" strokeDasharray="3 2" opacity="0.5" />
              {/* Small "X" marks showing removal */}
              <path d={`M${frontAxle.x - 4} ${frontAxle.y - 77} L${frontAxle.x} ${frontAxle.y - 73}`} stroke={DANGER} strokeWidth="1" opacity="0.6" />
              <path d={`M${frontAxle.x} ${frontAxle.y - 77} L${frontAxle.x - 4} ${frontAxle.y - 73}`} stroke={DANGER} strokeWidth="1" opacity="0.6" />
            </>
          )}
          {/* At medium weight (20 lb): fenders removed */}
          {weight >= 20 && (
            <>
              {/* Front fender ghost - more visible */}
              <path
                d={`M${frontAxle.x - 20} ${frontAxle.y - 25} Q${frontAxle.x} ${frontAxle.y - 38} ${frontAxle.x + 20} ${frontAxle.y - 25}`}
                fill="none"
                stroke={STRUCT}
                strokeWidth="2"
                strokeDasharray="4 3"
                opacity="0.45"
              />
              {/* Rear fender ghost */}
              <path
                d={`M${rearAxle.x - 16} ${rearAxle.y - 22} Q${rearAxle.x} ${rearAxle.y - 35} ${rearAxle.x + 16} ${rearAxle.y - 22}`}
                fill="none"
                stroke={STRUCT}
                strokeWidth="2"
                strokeDasharray="4 3"
                opacity="0.45"
              />
              {/* Removal marks */}
              <path d={`M${frontAxle.x - 2} ${frontAxle.y - 32} L${frontAxle.x + 2} ${frontAxle.y - 28}`} stroke={DANGER} strokeWidth="1.2" opacity="0.5" />
              <path d={`M${frontAxle.x + 2} ${frontAxle.y - 32} L${frontAxle.x - 2} ${frontAxle.y - 28}`} stroke={DANGER} strokeWidth="1.2" opacity="0.5" />
            </>
          )}
          {/* At extreme weight (30 lb): seat narrowed, more stripped look */}
          {weight >= 30 && (
            <>
              {/* Narrowed seat ghost - original wider seat shown as dashed */}
              <path
                d={`M95 85 Q140 78 185 85`}
                fill="none"
                stroke={STRUCT}
                strokeWidth="2.2"
                strokeDasharray="5 4"
                opacity="0.4"
              />
              {/* Kickstand ghost */}
              <line x1={150} y1={ground - 5} x2={145} y2={ground + 3} stroke={STRUCT} strokeWidth="1.8" strokeDasharray="3 2" opacity="0.4" />
              {/* Weight reduction indicator - lighter color overlay on frame */}
              <rect x="100" y="70" width="80" height="30" rx="4" fill={VOLT} opacity="0.08" />
            </>
          )}
        </g>
      )}
    </svg>
  );
}
