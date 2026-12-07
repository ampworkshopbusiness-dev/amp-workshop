import type { ReactNode } from "react";
import type { FrameBody } from "../../data/types";
import type { SceneProps } from "./types";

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
 * The rear end of a frame that has travel. It moves against the sprung mass, so it carries
 * its own copy of the same clock rather than a new one - two clocks would drift.
 */
const rearEnd = (g: Geo, children: ReactNode) => (
  <g>
    {g.rearShock && g.rearDrop > 0 && (
      <animateTransform
        attributeName="transform"
        type="translate"
        values={`0 ${(-g.rearDrop).toFixed(1)}; 0 0; ${(-g.rearDrop * 0.5).toFixed(1)} 0; 0 0; 0 ${(-g.rearDrop).toFixed(1)}`}
        keyTimes={KEYS}
        calcMode="spline"
        keySplines={SPLINES}
        dur={BOUNCE}
        repeatCount="indefinite"
      />
    )}
    {children}
  </g>
);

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
    </>
  );
};

const diamondUnsprung = (g: Geo) =>
  stanchion(g, { x: g.frontAxle.x - 3, y: g.frontAxle.y - g.wheelR * 0.66 }, g.frontAxle);

/**
 * The fat hardtail is the diamond with a rear end built for four inches of tire: the stays
 * drawn as a pair spread apart by an axle plate, because the spacing is the whole reason to
 * buy the frame. The tire itself is picked separately, so it is not drawn here.
 */
const fatSprung = (g: Geo) => (
  <>
    {diamondSprung(g)}
    {/* the second chainstay, reaching the far side of the rear end */}
    {tube(`M${g.rearAxle.x + 44} ${g.rearAxle.y + 17} L${g.rearAxle.x + 10} ${g.rearAxle.y + 11}`, 3.4)}
    {/* the far-side seat stay, which is the only part of the diamond a fat frame spreads */}
    {tube(`M${g.rearAxle.x + 14} ${g.rearAxle.y - 12} L${g.rearAxle.x + 42} ${g.rearAxle.y - 36}`, 3)}
    {/* the spacing itself, drawn as the axle plate between the paired stays. Not a box over
        the hub: the motor glow has to stay visible, and in side view a wide hub is not a
        thing you can see anyway. */}
    {tube(`M${g.rearAxle.x + 6} ${g.rearAxle.y + 12} h16`, 6, STRUCT)}
    {/* the crown a fat fork needs, sitting on top of the lowers */}
    {tube(`M${g.frontAxle.x - 14} ${g.frontAxle.y - g.wheelR * 0.62} h18`, 8, STRUCT)}
  </>
);

/* ---------------------------------------------------------------- full susp */

/**
 * The full-suspension frame: a slacker front end with the battery in the down tube, and a
 * rear triangle that hangs off a rocker rather than the seat tube. The linkages are the
 * maintenance, so they are drawn as pivots you can count.
 */
const fullSusSprung = (g: Geo) => {
  const { rearAxle: ra, frontAxle: fa, wheelR: R } = g;
  const seatTop = { x: 140, y: ra.y - 54 };
  const headTop = { x: fa.x - 24, y: fa.y - 58 };
  const pivot = { x: ra.x + 46, y: ra.y + 6 };
  return (
    <>
      {tube(`M${pivot.x} ${pivot.y} L${seatTop.x - 4} ${seatTop.y} L${headTop.x + 4} ${headTop.y + 4}`, 5)}
      {tube(`M${seatTop.x} ${seatTop.y + 4} L${pivot.x} ${pivot.y}`, 4.5)}
      {tube(`M${headTop.x + 6} ${headTop.y + 6} L${fa.x - 2} ${fa.y - R * 0.4}`, 6, STRUCT)}
      {tube(`M${headTop.x - 12} ${headTop.y - 6} q16 -8 30 -1`, 4, STRUCT)}
      {/* a dropper post is two stages, which is how you can tell it from a seat post */}
      {tube(`M${seatTop.x - 4} ${seatTop.y - 4} L${seatTop.x - 4} ${seatTop.y + 20}`, 5, STRUCT)}
      {tube(`M${seatTop.x - 4} ${seatTop.y + 12} L${seatTop.x - 4} ${seatTop.y + 22}`, 2.6, FRAME)}
      <path d={`M${seatTop.x - 16} ${seatTop.y - 8} q12 -6 24 -1 q6 3 -3 6 l-17 1 z`} fill={STRUCT} stroke={FRAME} strokeWidth="1.2" />
      {pack(g, ra.x + 40, ra.y - 30)}
      {rearEnd(
        g,
        <>
          {tube(`M${ra.x} ${ra.y} L${seatTop.x - 10} ${seatTop.y + 6}`, 3.2)}
          {tube(`M${ra.x} ${ra.y} L${pivot.x} ${pivot.y}`, 4)}
          {tube(`M${seatTop.x - 14} ${seatTop.y + 16} L${pivot.x - 6} ${pivot.y - 8}`, 5, CYAN)}
          <circle cx={pivot.x} cy={pivot.y} r="3.6" fill="var(--well-deep)" stroke={STRUCT} strokeWidth="1.8" />
        </>,
      )}
    </>
  );
};

const fullSusUnsprung = (g: Geo) =>
  stanchion(g, { x: g.frontAxle.x - 3, y: g.frontAxle.y - g.wheelR * 0.56 }, g.frontAxle);

/* -------------------------------------------------------------------- moped */

/** A point on a circle around an axle, in degrees, for fenders and panels that hug a tire. */
const pol = (c: Point, r: number, deg: number): Point => ({
  x: c.x + r * Math.cos((deg * Math.PI) / 180),
  y: c.y + r * Math.sin((deg * Math.PI) / 180),
});

/**
 * The moped, traced from the side of a Vespa-shaped electric scooter: a leg shield and a
 * floorboard instead of a triangle, a seat that carries two, small wheels.
 *
 * The step-through is the whole shape, so the body is anchored to the ground line rather
 * than to the wheels and only pushed up when a big tire would clip it. That is also why the
 * pack sits in the floorboard well: a scooter has no down tube to hide one in.
 */
const mopedSprung = (g: Geo) => {
  const { rearAxle: ra, frontAxle: fa, wheelR: R, ground } = g;
  const deck = ground - 30;
  const shieldTop = Math.min(deck - 68, fa.y - R - 8);
  const seatY = Math.min(deck - 42, ra.y - R - 12);
  const boardBack = ra.x + 46;
  const boardFront = fa.x - 58;
  const base = { x: boardFront, y: deck - 2 };
  const top = { x: boardFront - 16, y: shieldTop };
  const rr = R + 8;
  const panelA = pol(ra, rr, 205);
  const panelB = pol(ra, rr, -52);
  return (
    <>
      {/* the floorboard, drawn level: a raked board is what makes this read as a bike */}
      {tube(`M${boardBack} ${deck} H${boardFront}`, 6)}
      {tube(`M${boardBack - 4} ${deck - 4} H${boardFront + 4}`, 3, STRUCT)}
      {/* the leg shield bulging forward as it rises, then the cowl the headlight lives in */}
      {tube(`M${base.x} ${base.y} q16 ${(top.y - base.y) * 0.5} ${top.x - base.x} ${top.y - base.y}`, 6, STRUCT)}
      <rect
        x={top.x - 4}
        y={top.y - 10}
        width="28"
        height="20"
        rx="7"
        fill="var(--well-deep)"
        stroke={STRUCT}
        strokeWidth="2.4"
      />
      {tube(`M${top.x + 6} ${top.y - 12} q12 -6 22 -1`, 4, STRUCT)}
      {/* the long flat seat over the rear wheel, grab rail curling off its back end */}
      {tube(`M${ra.x + 12} ${seatY} L${fa.x - 88} ${seatY + 6}`, 9, STRUCT)}
      {tube(`M${ra.x + 12} ${seatY - 4} q-12 2 -13 13`, 3)}
      {/* the body panel hugging the rear tire, dropping to the back of the board */}
      {tube(
        `M${panelA.x.toFixed(1)} ${panelA.y.toFixed(1)} A${rr} ${rr} 0 0 1 ${panelB.x.toFixed(1)} ${panelB.y.toFixed(1)}`,
        5,
      )}
      {tube(`M${panelB.x.toFixed(1)} ${panelB.y.toFixed(1)} L${boardBack} ${deck - 3}`, 4.5)}
      {pack(g, boardBack + 6, deck + 4)}
      {rearEnd(g, tube(`M${ra.x + 34} ${seatY + 22} L${ra.x + 12} ${ra.y - 2}`, 5, CYAN))}
    </>
  );
};

const mopedUnsprung = (g: Geo) => {
  const { frontAxle: fa, wheelR: R } = g;
  const rr = R + 7;
  const a = pol(fa, rr, -168);
  const b = pol(fa, rr, -58);
  return (
    <>
      {tube(`M${fa.x - 12} ${fa.y - R - 6} L${fa.x} ${fa.y}`, 5, CYAN)}
      {tube(
        `M${a.x.toFixed(1)} ${a.y.toFixed(1)} A${rr} ${rr} 0 0 1 ${b.x.toFixed(1)} ${b.y.toFixed(1)}`,
        3.4,
      )}
    </>
  );
};

/* ---------------------------------------------------------------- e-moto */

/**
 * The dirt bike / e-moto, traced from a Surron-shaped machine: long raked forks with a
 * beak fender bolted halfway down them, a flat seat running up to a rear plate, the pack
 * in a low central cage with the fins forward, and a boxy swingarm.
 *
 * No pedals and no crank are drawn, because that is what the frame's own note says.
 */
const motoSprung = (g: Geo) => {
  const { rearAxle: ra, frontAxle: fa, wheelR: R } = g;
  /* High and flat: the bars are the top of the drawing, the seat runs level above both
     wheels, and every mechanical part hangs below the seat line. */
  const head = { x: fa.x - 52, y: ra.y - R - 40 };
  const seatY = ra.y - R - 14;
  const cage = { x: ra.x + 50, y: seatY + 30 };
  const pivot = { x: ra.x + 66, y: seatY + 26 };
  return (
    <>
      {/* the head tube along the steering axis, and the flat bars on a riser above it */}
      {tube(`M${head.x - 4} ${head.y - 6} L${head.x + 6} ${head.y + 18}`, 7, STRUCT)}
      {tube(`M${head.x + 4} ${head.y + 14} L${fa.x - 14} ${fa.y - R * 0.55}`, 6, STRUCT)}
      {tube(`M${head.x - 2} ${head.y - 6} v-8`, 4, STRUCT)}
      {tube(`M${head.x - 20} ${head.y - 14} h34`, 4.5, STRUCT)}
      {/* the front number plate, slung under the bars on the head tube */}
      <path d={`M${head.x - 8} ${head.y + 2} q18 4 20 18 q-18 4 -28 -6 z`} fill="var(--well-deep)" stroke={STRUCT} strokeWidth="2.2" />
      {/* the seat, running back to a tail that kicks up over the rear tire */}
      {tube(`M${ra.x + 2} ${seatY + 2} L${fa.x - 78} ${seatY - 2}`, 8, STRUCT)}
      {tube(`M${ra.x + 2} ${seatY - 2} q-16 2 -20 16`, 3.4)}
      {/* the spine from the tank to the head tube, which ties the front end to the body */}
      {tube(`M${fa.x - 76} ${seatY + 2} L${head.x + 12} ${head.y + 14}`, 4.5)}
      {/* the cage the pack sits in, low and central, with the cooling fins ahead of it */}
      {tube(
        `M${cage.x - 5} ${cage.y - 5} h${g.packW + 10} v${g.packH + 10} h-${g.packW + 10} z`,
        3.4,
      )}
      {pack(g, cage.x, cage.y)}
      {tube(`M${cage.x - 14} ${cage.y + 2} v${g.packH - 4}`, 2.2, STRUCT)}
      {tube(`M${cage.x - 19} ${cage.y + 2} v${g.packH - 4}`, 2.2, STRUCT)}
      {rearEnd(
        g,
        <>
          {tube(`M${pivot.x} ${pivot.y} L${ra.x} ${ra.y}`, 6)}
          {tube(`M${pivot.x} ${pivot.y + 8} L${ra.x} ${ra.y + 6}`, 4)}
          {tube(`M${pivot.x + 6} ${pivot.y - 24} L${pivot.x - 12} ${pivot.y - 2}`, 5, CYAN)}
          <circle cx={pivot.x} cy={pivot.y} r="3.4" fill="var(--well-deep)" stroke={STRUCT} strokeWidth="1.8" />
        </>,
      )}
      {/* a foot peg where a pedal would be */}
      {tube(`M${pivot.x - 8} ${pivot.y + 8} h14`, 4, STRUCT)}
    </>
  );
};

const motoUnsprung = (g: Geo) => {
  const { frontAxle: fa, wheelR: R } = g;
  const rr = R + 7;
  const a = pol(fa, rr, -158);
  const b = pol(fa, rr, -108);
  const tip = { x: fa.x + rr * 0.62, y: fa.y - rr * 0.42 };
  return (
    <>
      {tube(`M${fa.x - 14} ${fa.y - R * 0.75} L${fa.x} ${fa.y}`, 7, CYAN)}
      {/* the beak: a thin fender bolted to the fork, reaching forward past the tire */}
      {tube(
        `M${a.x.toFixed(1)} ${a.y.toFixed(1)} A${rr} ${rr} 0 0 1 ${b.x.toFixed(1)} ${b.y.toFixed(1)} L${tip.x.toFixed(1)} ${tip.y.toFixed(1)} Z`,
        2.6,
        STRUCT,
      )}
    </>
  );
};

/**
 * One silhouette per frame shape, keyed by the `body` a frame names in `src/data/builds.ts`.
 *
 * Typed as a `Record` over the whole union, which is the point: add a frame that names a
 * body nobody has traced and `npm run typecheck` fails instead of drawing a bicycle and
 * looking plausible. The shapes are traced from the side view of real machines - a
 * Vespa-style scooter, a Surron-style e-moto, a fat-tire mini e-bike - not from memory,
 * because the differences are the information.
 */
const BODIES: Record<FrameBody, { sprung: (g: Geo) => ReactNode; unsprung: (g: Geo) => ReactNode }> = {
  diamond: { sprung: diamondSprung, unsprung: diamondUnsprung },
  "fat-diamond": { sprung: fatSprung, unsprung: diamondUnsprung },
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
