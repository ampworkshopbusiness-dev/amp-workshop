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
 * A crank and one pedal, for the frames that arrive with pedals.
 *
 * The moped and the e-moto are drawn without it: they have a foot peg instead, which is the
 * distinction the lab warns you about, not decoration.
 */
const crank = (c: Point) => (
  <>
    <circle cx={c.x} cy={c.y} r="9" fill="none" stroke={STRUCT} strokeWidth="2.2" />
    {tube(`M${c.x} ${c.y} L${c.x - 7} ${c.y + 9}`, 3, STRUCT)}
    {tube(`M${c.x - 12} ${c.y + 9} h10`, 4, FRAME)}
  </>
);

/** A point on a circle around an axle, in degrees, for fenders and panels that hug a tire. */
const pol = (c: Point, r: number, deg: number): Point => ({
  x: c.x + r * Math.cos((deg * Math.PI) / 180),
  y: c.y + r * Math.sin((deg * Math.PI) / 180),
});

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
 * The fat tire e-bike, traced from an Eskute-style utility bike.
 *
 * It is not a wide diamond: the battery is a box bolted to the *outside* of a deep down
 * tube, the bars and the seat sit high over small fat wheels, and a drum headlight is
 * mounted on the front of the head tube. The pack keeps the size and volts tint it has on
 * every other body, because the box on the frame is the pack you picked.
 */
const fatTireSprung = (g: Geo) => {
  const { rearAxle: ra, frontAxle: fa, wheelR: R, ground } = g;
  const crownY = fa.y - R - 12;
  const crown = steerAxis(g, crownY, 0.36);
  const htTop = steerAxis(g, crownY - 28, 0.36);
  const bb = { x: 152, y: ground - 16 };
  const seatY = Math.min(crown.y + 4, ra.y - R - 6);
  const seatTubeTop = { x: 132, y: seatY + 16 };
  const tilt = (Math.atan2(crown.y - bb.y, crown.x + 4 - bb.x) * 180) / Math.PI;
  return (
    <>
      {/* the deep down tube, and the pack bolted to the flat of it, tilted to match */}
      {tube(`M${crown.x + 4} ${crown.y + 2} L${bb.x + 4} ${bb.y}`, 8)}
      <g transform={`rotate(${tilt.toFixed(1)} ${bb.x} ${bb.y})`}>{pack(g, bb.x + 18, bb.y - 11)}</g>
      {tube(`M${htTop.x} ${htTop.y} L${crown.x} ${crown.y}`, 7, STRUCT)}
      {tube(`M${htTop.x + 2} ${htTop.y + 14} L${seatTubeTop.x - 4} ${seatTubeTop.y - 2}`, 5)}
      {tube(`M${seatTubeTop.x} ${seatTubeTop.y} L${bb.x} ${bb.y}`, 5)}
      {crank(bb)}
      {/* the bench: long, flat, ribbed, on a plain post, running back over the rear wheel */}
      {tube(`M${seatTubeTop.x} ${seatTubeTop.y - 14} v14`, 4, STRUCT)}
      {tube(`M${ra.x - 26} ${seatY} L${seatTubeTop.x + 20} ${seatY - 3}`, 10, STRUCT)}
      {[0, 1, 2, 3, 4].map((i) => (
        <path
          key={i}
          d={`M${ra.x - 20 + i * 14} ${seatY - 5} v10`}
          stroke={FRAME}
          strokeWidth="1.2"
          opacity="0.5"
          fill="none"
        />
      ))}
      {tube(`M${ra.x - 26} ${seatY - 4} q-9 4 -8 13`, 3)}
      {/* the headlight, on the front of the head tube where the picture puts it */}
      <circle cx={crown.x + 12} cy={crown.y - 20} r="8" fill="var(--well-deep)" stroke={STRUCT} strokeWidth="2.6" />
      {tube(`M${crown.x + 2} ${crown.y - 20} h10`, 2.6, STRUCT)}
      {/* the bars on a stem, swept slightly up */}
      {tube(`M${htTop.x + 2} ${htTop.y + 2} v-12`, 4, STRUCT)}
      {tube(`M${htTop.x - 14} ${htTop.y - 12} q16 -7 34 -1`, 4.5, STRUCT)}
      {/* the rear end is rigid, which is the point of this frame: nothing here moves */}
      {tube(`M${ra.x} ${ra.y} L${seatTubeTop.x - 2} ${seatTubeTop.y - 6}`, 3.4)}
      {tube(`M${ra.x} ${ra.y} L${bb.x - 4} ${bb.y + 2}`, 4.5)}
    </>
  );
};

const fatTireUnsprung = (g: Geo) => {
  const { rearAxle: ra, frontAxle: fa, wheelR: R } = g;
  const crown = steerAxis(g, fa.y - R - 12, 0.36);
  const rr = R + 8;
  const fender = (c: Point, from: number, to: number) =>
    tube(
      `M${pol(c, rr, from).x.toFixed(1)} ${pol(c, rr, from).y.toFixed(1)} A${rr} ${rr} 0 0 1 ${pol(c, rr, to).x.toFixed(1)} ${pol(c, rr, to).y.toFixed(1)}`,
      3.4,
      STRUCT,
    );
  return (
    <>
      {stanchion(g, { x: crown.x + 2, y: crown.y + 4 }, fa, 7)}
      {/* both tires get a full fender: a fat bike is a wet-weather utility machine */}
      {fender(fa, -172, -30)}
      {fender(ra, -168, -52)}
    </>
  );
};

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

/**
 * The moped-style frame, traced from a fat tire mini-moto: a flat deck you put your feet
 * on, a long raked steering column carrying wide swept-back bars, and a bench seat on two
 * struts with a rack over the rear wheel.
 *
 * There is no leg shield and no cowl, because there is no scooter body on this machine - it
 * is a welded tube frame with a seat bolted to the back of it. The deck is the low part, so
 * it is clamped against the rear hub rather than the tire crown: a big tire lifts it off the
 * ground line instead of pushing it up over the wheel.
 */
const mopedFront = (g: Geo) => {
  const deck = Math.min(g.ground - 26, g.rearAxle.y + 4);
  const topY = Math.min(deck - 76, g.frontAxle.y - g.wheelR - 2);
  return {
    deck,
    top: steerAxis(g, topY, 0.55),
    crown: steerAxis(g, topY + 30, 0.55),
    railJoin: steerAxis(g, topY + 48, 0.55),
  };
};

const mopedSprung = (g: Geo) => {
  const { rearAxle: ra, frontAxle: fa, wheelR: R } = g;
  const { deck, top, crown, railJoin } = mopedFront(g);
  const seatY = Math.min(deck - 40, ra.y - R - 10);
  const boardBack = ra.x + 30;
  const boardFront = fa.x - 56;
  const pivot = { x: ra.x + 52, y: deck - 4 };
  return (
    <>
      {/* the deck, level, with the two rails that close the triangle up to the column */}
      {tube(`M${boardBack} ${deck} H${boardFront}`, 7)}
      {tube(`M${boardFront} ${deck} L${railJoin.x} ${railJoin.y}`, 6)}
      {tube(`M${boardBack - 6} ${deck - 3} L${crown.x} ${crown.y + 6}`, 4)}
      {/* the column, the stem, and the wide bars with both grips swept back */}
      {tube(`M${top.x} ${top.y} L${crown.x} ${crown.y}`, 8, STRUCT)}
      {tube(`M${top.x} ${top.y} v-10`, 4, STRUCT)}
      {tube(`M${top.x - 22} ${top.y - 10} h40`, 5, STRUCT)}
      {tube(`M${top.x + 18} ${top.y - 10} q10 4 11 13`, 4.5, STRUCT)}
      {tube(`M${top.x - 22} ${top.y - 10} q-10 4 -11 13`, 4.5, STRUCT)}
      {/* the bench on two struts, with the rack that runs off its back end */}
      {tube(`M${ra.x - 18} ${seatY} L${fa.x - 96} ${seatY + 2}`, 10, STRUCT)}
      {tube(`M${ra.x - 10} ${seatY + 5} v${(deck - seatY - 5).toFixed(1)}`, 3.4, STRUCT)}
      {tube(`M${fa.x - 100} ${seatY + 7} l-10 ${(deck - seatY - 7).toFixed(1)}`, 3.4, STRUCT)}
      {tube(`M${ra.x - 18} ${seatY + 6} L${ra.x - 44} ${seatY + 12}`, 3.4, STRUCT)}
      {/* the pack under the seat, where this frame actually carries it, and a foot peg
          instead of a crank - there are no pedals on a machine like this */}
      {pack(g, ra.x + 34, seatY + 12)}
      {tube(`M${fa.x - 104} ${deck + 4} h16`, 4.5, STRUCT)}
      {rearEnd(
        g,
        <>
          {tube(`M${pivot.x} ${pivot.y} L${ra.x} ${ra.y}`, 5)}
          {tube(`M${pivot.x + 4} ${pivot.y - 18} L${ra.x + 18} ${ra.y - 2}`, 3.4, CYAN)}
          <circle cx={pivot.x} cy={pivot.y} r="3.2" fill="var(--well-deep)" stroke={STRUCT} strokeWidth="1.8" />
        </>,
      )}
    </>
  );
};

const mopedUnsprung = (g: Geo) => {
  const { frontAxle: fa, wheelR: R } = g;
  const { crown } = mopedFront(g);
  const rr = R + 8;
  const a = pol(fa, rr, -176);
  const b = pol(fa, rr, -34);
  return (
    <>
      {stanchion(g, { x: crown.x + 2, y: crown.y + 4 }, fa, 6)}
      {tube(
        `M${a.x.toFixed(1)} ${a.y.toFixed(1)} A${rr} ${rr} 0 0 1 ${b.x.toFixed(1)} ${b.y.toFixed(1)}`,
        3.4,
        STRUCT,
      )}
    </>
  );
};

/* ---------------------------------------------------------------- e-moto */

/**
 * The dirt bike / e-moto, traced from a Cemoto-shaped machine: one faceted shroud where an
 * engine would be, a flat seat behind it running into a long tail plate that overhangs the
 * rear wheel, high wide bars with a dash between them, and a long low beak on the forks.
 *
 * No pedals and no crank, because that is what the frame's own note says - a foot peg is
 * drawn in their place.
 */
const motoAxis = (g: Geo) => {
  const seatY = g.frontAxle.y - g.wheelR - 8;
  const clampY = seatY - 30;
  return {
    seatY,
    top: steerAxis(g, clampY - 12, 0.51),
    clamp: steerAxis(g, clampY, 0.51),
    mid: steerAxis(g, g.frontAxle.y - g.wheelR * 0.75, 0.51),
  };
};

const motoSprung = (g: Geo) => {
  const { rearAxle: ra } = g;
  const { seatY, top, clamp, mid } = motoAxis(g);
  /* The mass is a five-sided wedge: a nose that hangs down off the head tube, a belly that
     dips lowest over the motor, and a rear that rises back to the swingarm pivot. A
     rectangle here reads as a cargo crate, and a triangle reads as a slash - both were
     rendered before this shape was. */
  const noseTop = { x: clamp.x + 4, y: clamp.y + 12 };
  const noseLow = { x: clamp.x - 8, y: seatY + 44 };
  const belly = { x: ra.x + 78, y: seatY + 52 };
  const rearLow = { x: ra.x + 26, y: seatY + 40 };
  const tank = { x: ra.x + 40, y: seatY + 10 };
  const shroud = [noseTop, noseLow, belly, rearLow, tank];
  const cage = { x: ra.x + 44, y: seatY + 14 };
  const pivot = { x: ra.x + 34, y: seatY + 28 };
  return (
    <>
      {/* the column and the fork uppers down to the lower clamp, then the bars above it */}
      {tube(`M${top.x} ${top.y} L${mid.x} ${mid.y}`, 6, STRUCT)}
      {tube(`M${mid.x - 11} ${mid.y - 5} h22`, 4, STRUCT)}
      {tube(`M${clamp.x - 10} ${clamp.y + 5} h20`, 4, STRUCT)}
      {tube(`M${top.x - 20} ${top.y - 2} h40`, 4.5, STRUCT)}
      <rect
        x={top.x + 6}
        y={top.y - 14}
        width="17"
        height="10"
        rx="3"
        fill="var(--well-deep)"
        stroke={STRUCT}
        strokeWidth="2"
      />
      {/* the front number plate, slung under the bars on the column */}
      <path
        d={`M${clamp.x - 4} ${clamp.y + 6} q20 6 22 22 q-20 4 -30 -8 z`}
        fill="var(--well-deep)"
        stroke={STRUCT}
        strokeWidth="2.2"
      />
      <path
        d={`M${shroud.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" L ")} Z`}
        fill="var(--well-deep)"
        stroke={FRAME}
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      {/* two facet seams so the mass is a body panel and not a void, and the pack it hides */}
      {tube(`M${noseTop.x - 12} ${noseTop.y + 16} L${noseLow.x + 8} ${noseLow.y - 4}`, 2.2, STRUCT)}
      {tube(`M${rearLow.x + 6} ${rearLow.y - 10} L${tank.x + 2} ${tank.y + 12}`, 2.2, STRUCT)}
      {pack(g, cage.x, cage.y)}
      {/* the seat behind the tank, and the long tail plate that hangs out over the wheel */}
      {tube(`M${ra.x + 74} ${seatY - 1} L${ra.x + 4} ${seatY - 1}`, 8, STRUCT)}
      <path
        d={`M${ra.x + 8} ${seatY - 5} L${ra.x - 52} ${seatY - 15} L${ra.x - 50} ${seatY - 4} L${ra.x + 6} ${seatY + 4} Z`}
        fill="var(--well-deep)"
        stroke={FRAME}
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      {rearEnd(
        g,
        <>
          {tube(`M${pivot.x} ${pivot.y} L${ra.x} ${ra.y}`, 6)}
          {tube(`M${pivot.x} ${pivot.y + 8} L${ra.x} ${ra.y + 6}`, 4)}
          {tube(`M${pivot.x - 16} ${pivot.y - 24} L${pivot.x - 34} ${pivot.y - 4}`, 5, CYAN)}
          <circle cx={pivot.x} cy={pivot.y} r="3.4" fill="var(--well-deep)" stroke={STRUCT} strokeWidth="1.8" />
        </>,
      )}
      {/* a foot peg under the shroud, where a pedal would be */}
      {tube(`M${pivot.x + 6} ${seatY + 44} h18`, 4, STRUCT)}
    </>
  );
};

const motoUnsprung = (g: Geo) => {
  const { frontAxle: fa, wheelR: R } = g;
  const { mid } = motoAxis(g);
  /* The beak is a wedge that hugs the tire, not an arc across it: an outer edge just off the
     knobs from just past vertical to low-forward, and an inner edge that pulls back to a
     shorter arc so the whole thing tapers to a point over the front of the wheel. */
  const rr = R + 7;
  const ri = rr - 15;
  const o1 = pol(fa, rr, -104);
  const o2 = pol(fa, rr, -25);
  const i2 = pol(fa, ri, -46);
  const i1 = pol(fa, ri, -110);
  const n = (p: Point) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
  return (
    <>
      {tube(`M${mid.x} ${mid.y} L${fa.x} ${fa.y}`, 7, CYAN)}
      <path
        d={`M${n(o1)} A${rr} ${rr} 0 0 1 ${n(o2)} L${n(i2)} A${ri} ${ri} 0 0 0 ${n(i1)} Z`}
        fill="var(--well-deep)"
        stroke={STRUCT}
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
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
 * The shapes are traced from the side of real machines - a fat tire utility e-bike, a fat
 * tire mini-moto, a Surron-shaped e-moto - not from memory, because the differences are the
 * information.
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
