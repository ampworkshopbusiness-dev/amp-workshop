import type { ReactNode } from "react";
import type { FrameBody } from "../../data/types";
import type { BuildRigSpec, SceneProps } from "./types";
import { GlowFilter } from "./lighting";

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
 * The bike this site draws when nothing has been picked: the shop's own stock moped.
 *
 * One constant because the labs page preview, the mods lab and the throttle sticker all need it,
 * and three copies of six numbers is how a drawing starts disagreeing with the arithmetic beside it.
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
  /** Front wheel radius, for e-motos with different front/rear sizes. */
  frontWheelR: number;
  ground: number;
  /** The pack: width from watt-hours, tint from volts. The body decides where it sits. */
  packW: number;
  packH: number;
  packTone: string;
  /** Where this body carries the pack and the board, so the trim and the wires follow them. */
  packAt: Point;
  ctrlAt: Point;
  /** The controller box: width from the picked board's battery-side amps. */
  ctrlW: number;
  /** How far the sprung mass drops onto the wheels, and how far the rear end lifts. */
  drop: number;
  rearDrop: number;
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
  /** Battery cooling level for the vents drawn under the pack. */
  batteryCooling?: number;
  /** Drivetrain upkeep level: how bright the chain reads. */
  drivetrain?: number;
  /** Sprocket and chainring teeth, so the gearing is drawn to scale rather than asserted. */
  sprocket?: number;
  chainring?: number;
}

/** A tube. Round caps and joins, because every one of these is a piece of metal. */
const tube = (d: string, w: number, c = FRAME) => (
  <path d={d} stroke={c} strokeWidth={w} fill="none" strokeLinecap="round" strokeLinejoin="round" />
);

/**
 * The battery box, wherever the body puts it. One size rule for all three shapes.
 * Color shifts toward red when discharge rate is high (motor watts / pack capacity).
 */
const pack = (g: Geo, x: number, y: number, motorWatts?: number) => {
  const dischargeRate = motorWatts ? Math.min(1, motorWatts / Math.max(100, g.packW * 25)) : 0;
  const packColor = dischargeRate > 0.3
    ? `color-mix(in oklab, ${DANGER} ${dischargeRate * 40}%, ${g.packTone})`
    : g.packTone;
  /* Cells across the case, so a big pack reads as many of them rather than one big box. */
  const cells = Math.max(2, Math.floor(g.packW / 7));
  const cellW = (g.packW - 6) / cells;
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
      {/* They blink out of step because that is what a pack under load does - the sag
          is not synchronised across the series groups. */}
      {Array.from({ length: cells }).map((_, i) => (
        <rect
          key={i}
          x={x + 3 + i * cellW}
          y={y + 4}
          width={Math.max(2, cellW - 2)}
          height={Math.max(4, g.packH - 8)}
          rx="1"
          fill={packColor}
          opacity="0.22"
        >
          <animate
            attributeName="opacity"
            values="0.34;0.14;0.3;0.18;0.34"
            dur={`${(2.4 + i * 0.3).toFixed(1)}s`}
            repeatCount="indefinite"
          />
        </rect>
      ))}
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
 * sized by its rating exactly as the hub is.
 *
 * Both cogs are drawn at the same millimetres-per-tooth, which is what a chain actually
 * is: tooth pitch is fixed, so radius grows in direct proportion to tooth count. The
 * units come out of the reference tire (a 26-inch wheel is 660 mm across and draws
 * `REF_R` wide), so a 44T rear sprocket is the same size relative to the wheel that it
 * is on the bike in the shop. That is why the front looks absurdly small: a motor spins
 * thousands of times a minute and a wheel does not, and the gearing is what takes up the
 * difference. `TUNE_TEETH` is the fallback when no gearing has been picked.
 */
const TEETH_PER_UNIT = 1 / 0.2606;
const TUNE_TEETH = { chainring: 14, sprocket: 44 };

const midDrive = (g: Geo, watts: number, tone: string, glow: number) => {
  const c = g.drive;
  const casingR = Math.max(9, Math.min(17, 8 + watts / 900));
  const teeth = {
    chainring: g.chainring ?? TUNE_TEETH.chainring,
    sprocket: g.sprocket ?? TUNE_TEETH.sprocket,
  };
  const ringR = Math.max(3, teeth.chainring / TEETH_PER_UNIT);
  const cogR = Math.max(4, teeth.sprocket / TEETH_PER_UNIT);
  const dx = g.rearAxle.x - c.x;
  const dy = g.rearAxle.y - c.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const run = (sign: number) =>
    `M${(c.x + nx * ringR * sign).toFixed(1)} ${(c.y + ny * ringR * sign).toFixed(1)} L${(
      g.rearAxle.x + nx * cogR * sign
    ).toFixed(1)} ${(g.rearAxle.y + ny * cogR * sign).toFixed(1)}`;
  /* A fresh chain catches the light; a neglected one does not. */
  const upkeep = 0.55 + Math.min(0.45, (g.drivetrain ?? 0) / 90);
  return (
    <g>
      {/* the two chain runs, travelling toward the rear wheel */}
      {[1, -1].map((sign) => (
        <path
          key={sign}
          d={run(sign)}
          stroke={STEEL}
          strokeWidth="1.7"
          strokeDasharray="2.4 1.6"
          fill="none"
          strokeLinecap="round"
          opacity={upkeep}
        >
          <animate attributeName="stroke-dashoffset" values="0;4" dur="0.45s" repeatCount="indefinite" />
        </path>
      ))}
      {/* the rear sprocket: plain steel, because nothing electrical lives on the axle */}
      <circle cx={g.rearAxle.x} cy={g.rearAxle.y} r={cogR} fill="var(--well-deep)" stroke={STEEL} strokeWidth="1.6" />
      {/* the chainring, toothed, on top of the casing so a small front sprocket still reads */}
      <circle cx={c.x} cy={c.y} r={ringR} fill="none" stroke={STEEL} strokeWidth="2.2" strokeDasharray="1.7 1.3" />
      {/* the motor casing, sized and heated by its rating exactly as the hub is */}
      <circle cx={c.x} cy={c.y} r={casingR + 9} fill={tone} opacity={glow * 0.28} filter="url(#hub-glow)" />
      <circle cx={c.x} cy={c.y} r={casingR} fill="var(--well-deep)" stroke={tone} strokeWidth="2.6" opacity={0.5 + glow * 0.5} />
      <circle cx={c.x} cy={c.y} r="3.2" fill={tone} />
      <circle cx={c.x} cy={c.y} r={ringR} fill="none" stroke={STEEL} strokeWidth="2" strokeDasharray="1.7 1.3" opacity="0.9" />
    </g>
  );
};

/**
 * A point on a steering axis that always passes through the axle handed to it.
 *
 * `rake` is how far back the bars sit per unit of height, so the head tube, the yoke and the
 * fork lowers of one body all come off the same line. Computing them separately is how a
 * fork ends up kinked in half the moment somebody picks a bigger tire.
 */
const steerAt = (axle: Point, y: number, rake: number): Point => ({
  x: +(axle.x - (axle.y - y) * rake).toFixed(1),
  y: +y.toFixed(1),
});

/** A point `d` units forward of the rear axle and `n` units above it. */
const at = (g: Geo, d: number, n: number): Point => ({
  x: +(g.rearAxle.x + d).toFixed(1),
  y: +(g.rearAxle.y - n).toFixed(1),
});

/**
 * The steering line of a *level* bike, which is what the body art is drawn against.
 *
 * The whole frame group is then rotated about the rear axle by the angle the picked front
 * wheel demands, and that rotation carries the head tube back onto the real axle. Points
 * taken off the real axle and then rotated would count the drop twice and kink the fork.
 */
const axis = (g: Geo, n: number, rake: number): Point =>
  steerAt({ x: g.frontAxle.x, y: g.rearAxle.y }, g.rearAxle.y - n, rake);

/**
 * How each body steers: trail per unit of head-tube height, and how high the crown and the
 * bars sit above the axle line.
 *
 * One table because the windscreen, the fenders and the frame tubes all hang off the same
 * steering head. When the bars were a magic number in the body art and a different one in
 * the aero overlay, the shield floated in empty air in front of the bike.
 */
const STEER: Record<FrameBody, { rake: number; crown: number; bars: number }> = {
  "fat-tire": { rake: 0.6, crown: 50, bars: 70 },
  minibike: { rake: 0.14, crown: 44, bars: 62 },
  moto: { rake: 0.55, crown: 56, bars: 78 },
};

const crownOf = (g: Geo, id: FrameBody): Point => axis(g, STEER[id].crown, STEER[id].rake);
const barsOf = (g: Geo, id: FrameBody): Point => axis(g, STEER[id].bars, STEER[id].rake);

/**
 * Three streamlines, each one a run of air that arrives ahead of the bike, bends around the
 * screen, and leaves behind it. Offsets are from the steering head.
 */
const WIND = [
  { in: 74, y: -36, cx: 8, cy: -46, out: -46, oy: -30, w: 2, dash: "6 4", dur: "1s" },
  { in: 78, y: -8, cx: 30, cy: -30, out: -40, oy: -16, w: 1.8, dash: "5 5", dur: "1.2s" },
  { in: 62, y: 12, cx: 18, cy: 2, out: -50, oy: 8, w: 1.5, dash: "4 6", dur: "1.4s" },
];

/**
 * True while the part the weight mod strips at `level` is still bolted on.
 * `src/data/mods.ts` owns those four levels; the drawing only asks which ones it is under.
 */
const on = (g: Geo, level: number): boolean => (g.weight ?? 0) < level;

/**
 * Plastic bodywork, drawn over the metal with the scene's own dark as its fill.
 *
 * Opaque is the point: a fairing hides what it covers, and when the weight mod strips it
 * there is nothing left behind, because the fender and the shroud only ever lived here.
 */
const panel = (d: string, tone = STRUCT) => (
  <path d={d} fill="var(--well-deep)" stroke={tone} strokeWidth="1.8" strokeLinejoin="round" />
);

/** A moulded cover rather than a drawing board: the same plastic, with rounded corners. */
const box = (x: number, y: number, w: number, h: number, r = 6) => (
  <rect
    x={x}
    y={y}
    width={w}
    height={h}
    rx={r}
    fill="var(--well-deep)"
    stroke={STRUCT}
    strokeWidth="1.8"
    strokeLinejoin="round"
  />
);

/**
 * A moulding seam.
 *
 * A fairing is a big flat shape filled with the scene's own dark, which on its own reads as
 * a hole cut in the picture. One lighter line across it and it reads as plastic again.
 */
const seam = (d: string) => (
  <path d={d} fill="none" stroke={STRUCT} strokeWidth="1.1" strokeLinecap="round" opacity="0.55" />
);

/** The front axle of a level bike, which is the only axle the body art may draw against. */
const nominalFront = (g: Geo): Point => ({ x: g.frontAxle.x, y: g.rearAxle.y });

/**
 * A mudblade over a wheel: an arc at `lift` above the tire, spanning two bearings.
 *
 * Radii come from the picked tire rather than from the drawing, so a 29er gets a long
 * sweeping fender and an 8.5" mini wheel gets a short stub, which is what the shop
 * actually sells. Angles are degrees with 90 straight up.
 */
const blade = (c: Point, r: number, lift: number, from: number, to: number): string => {
  const p = (deg: number, rr: number) => {
    const a = (deg * Math.PI) / 180;
    return `${(c.x + Math.cos(a) * rr).toFixed(1)} ${(c.y - Math.sin(a) * rr).toFixed(1)}`;
  };
  return `M${p(from, r + lift)} A${r + lift} ${r + lift} 0 0 1 ${p(to, r + lift)} L${p(
    to,
    r + lift - 4.5
  )} A${r + lift - 4.5} ${r + lift - 4.5} 0 0 0 ${p(from, r + lift - 4.5)} Z`;
};

/**
 * The plastic layer, per body, in the order the weight mod takes it off.
 *
 * The three levels are the ones `src/data/mods.ts` prints in the mod's own description -
 * 10 lb is the kickstand and rack, 20 is the fenders and the seat, 30 is everything
 * non-essential. The drawing strips exactly those and nothing else, so the bike you see
 * coming apart is the bike the maths priced.
 */
const fairings: Record<FrameBody, (g: Geo, crown: Point, headTop: Point) => ReactNode> = {
  "fat-tire": (g, crown, headTop) => (
    <>
      {on(g, 10) && (
        <>
          {tube(`M${g.rearAxle.x - 14} ${g.rearAxle.y - g.wheelR - 10} H${g.rearAxle.x + 26}`, 2.8, STRUCT)}
          {tube(`M${g.rearAxle.x + 22} ${g.rearAxle.y - g.wheelR - 10} V${g.rearAxle.y - 4}`, 2, STRUCT)}
          {tube(`M${g.rearAxle.x + 46} ${g.rearAxle.y + 4} L${g.rearAxle.x + 40} ${g.ground}`, 2.6, STRUCT)}
        </>
      )}
      {on(g, 20) && (
        <>
          {panel(blade(nominalFront(g), g.frontWheelR, 5, 25, 105))}
          {panel(blade(g.rearAxle, g.wheelR, 5, 62, 152))}
          {panel(`M${headTop.x - 10} ${headTop.y - 4} h13 v-11 h-13 z`)}
          {panel(`M${crown.x - 12} ${crown.y + 4} q10 -4 20 0 l-3 18 q-7 -3 -14 0 z`)}
        </>
      )}
      {on(g, 30) && (
        <>
          {/* the battery shell: trim over the case the pack rides in */}
          {box(g.packAt.x - g.packW / 2 - 3, g.packAt.y - 4, g.packW + 6, g.packH + 8)}
          {seam(`M${g.packAt.x - g.packW / 2} ${g.packAt.y + 5} h${g.packW}`)}
        </>
      )}
    </>
  ),

  minibike: (g, crown, headTop) => (
    <>
      {on(g, 10) && (
        <>
          {tube(`M${g.rearAxle.x - 16} ${g.rearAxle.y - g.wheelR - 8} H${g.rearAxle.x + 20}`, 2.8, STRUCT)}
          {tube(`M${g.rearAxle.x + 44} ${g.rearAxle.y + 2} L${g.rearAxle.x + 38} ${g.ground}`, 2.6, STRUCT)}
        </>
      )}
      {on(g, 20) && (
        <>
          {panel(blade(nominalFront(g), g.frontWheelR, 4, 20, 100))}
          {panel(blade(g.rearAxle, g.wheelR, 4, 70, 150))}
          {panel(`M${headTop.x - 12} ${headTop.y - 2} h14 v-10 h-14 z`)}
        </>
      )}
      {on(g, 30) && (
        <>
          {/* the side covers over the deck, and the shroud under the head tube */}
          {panel(`M${crown.x - 74} ${g.rearAxle.y - 34} L${crown.x - 6} ${crown.y + 6} l-2 20 L${crown.x - 78} ${g.rearAxle.y - 8} z`)}
          {seam(`M${crown.x - 70} ${g.rearAxle.y - 30} L${crown.x - 14} ${crown.y + 16}`)}
          {box(g.packAt.x - g.packW / 2 - 4, g.packAt.y - 4, g.packW + 8, g.packH + 8)}
        </>
      )}
    </>
  ),

  moto: (g, crown, headTop) => (
    <>
      {on(g, 10) && (
        <>{tube(`M${g.rearAxle.x + 62} ${g.rearAxle.y + 6} L${g.rearAxle.x + 56} ${g.ground}`, 2.6, STRUCT)}</>
      )}
      {on(g, 20) && (
        <>
          {/* the beak: mounted high, pointing forward, and the first plastic to come off */}
          {panel(blade(nominalFront(g), g.frontWheelR, 7, 12, 74))}
          {panel(blade(g.rearAxle, g.wheelR, 7, 84, 146))}
        </>
      )}
      {on(g, 30) && (
        <>
          {/* the faceted side shroud the pack lives inside, and the number plate behind the bars */}
          {panel(
            `M${g.packAt.x - g.packW / 2 - 7} ${g.packAt.y - 6} L${crown.x - 6} ${crown.y - 12} L${crown.x - 12} ${
              crown.y + 26
            } L${g.packAt.x + g.packW / 2 - 14} ${g.packAt.y + g.packH + 8} z`
          )}
          {seam(`M${g.packAt.x - g.packW / 2 - 2} ${g.packAt.y + 5} L${crown.x - 10} ${crown.y + 3}`)}
          {seam(`M${g.packAt.x - g.packW / 2 + 5} ${g.packAt.y + g.packH - 1} L${crown.x - 16} ${crown.y + 22}`)}
          {panel(`M${headTop.x - 4} ${headTop.y + 2} l16 6 l-4 22 l-14 -10 z`)}
          {panel(`M${headTop.x - 12} ${headTop.y - 2} h18 v-12 h-18 z`)}
        </>
      )}
    </>
  ),
};

/**
 * A saddle traced between its own nose and tail, forward end first.
 *
 * One helper over three anchor pairs rather than three freehand blobs, because the anchors
 * come off the axle: pick a bigger tire and the saddle rides up with the frame instead of
 * staying at the height it happened to be drawn at. `pad` is the cushion's thickness and
 * `tailLift` is how far the back stands proud of the nose, which is what separates a flat
 * dirt bike seat from a raked moped bench.
 */
const saddle = (nose: Point, tail: Point, pad: number, tailLift = 0): string => {
  const n = (v: number) => v.toFixed(1);
  const ty = tail.y - tailLift;
  const mid = (nose.x + tail.x) / 2;
  const crown = Math.min(nose.y, ty) - 1.5;
  return [
    `M${n(nose.x)} ${n(nose.y)}`,
    `Q${n(mid)} ${n(crown)} ${n(tail.x)} ${n(ty)}`,
    `L${n(tail.x - 1.5)} ${n(ty + pad)}`,
    `Q${n(mid)} ${n(crown + pad + 1.5)} ${n(nose.x - pad * 0.8)} ${n(nose.y + pad * 0.6)}`,
    "Z",
  ].join(" ");
};

/**
 * The saddle layer, per body - the same trick the plastic uses, and for the same reason.
 *
 * A seat used to be a six-unit bar laid into the metal, so the weight mod that takes it off
 * could not reach it: strip the bike to 30 lb and the drawing still showed a saddle, because
 * the saddle *was* the frame. It is its own layer now, opaque over the post it sits on, so the
 * metal under it is hidden while it is bolted on and there is nothing left to reveal once the
 * mod takes it. The post and the tail rail stay, because those are the parts you still have.
 *
 * Level 20 is the tier `src/data/mods.ts` prices as "fenders, heavy seat swapped", so the
 * picture and the invoice come apart at the same number.
 */
const seats: Record<FrameBody, (g: Geo) => ReactNode> = {
  /* A bicycle saddle: narrow at the nose, a wide flat back, level on its post. */
  "fat-tire": (g) => {
    const s = at(g, 60, 70);
    return (
      <>
        {panel(saddle(at(g, 77, 67), at(g, 43, 69), 6, 2))}
        {seam(`M${s.x - 14} ${s.y - 2} q10 -3 24 -3`)}
      </>
    );
  },
  /* A moped bench: long, flat, the back end swept up over the rear wheel. */
  minibike: (g) => (
    <>
      {panel(saddle(at(g, 38, 48), at(g, -8, 45), 8, 3))}
      {seam(`M${g.rearAxle.x - 4} ${g.rearAxle.y - 45} h34`)}
    </>
  ),
  /* An e-moto seat: one flat run from the tank junction out over the tire, tail proud. */
  moto: (g) => (
    <>
      {panel(saddle(at(g, 46, 58), at(g, 4, 62), 7, 3))}
      {seam(`M${g.rearAxle.x + 8} ${g.rearAxle.y - 62} l30 2`)}
    </>
  ),
};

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
 * The three frames the build lab draws, as hand-written line art.
 *
 * These used to be outlines auto-traced from the owner's studio reference photos, and the
 * tracing stopped being honest the day the wheels became the picked tire. The tracer scaled
 * a photo whose wheels are roughly 34 drawing units; the rig draws the 44-unit 26-inch tire
 * every entry in the tire list is measured against, so the mask that opens the wheel bays
 * was 45 units wide over a 34-unit photo wheel. It deleted the frame and left the tread and
 * the background noise - which is exactly what the lab then showed.
 *
 * Two rules keep these drawings from drifting the same way:
 *
 * - Every point hangs off the rear axle or off `axis`, the steering line of a level bike.
 *   Nothing is a magic number in canvas space, so a bigger tire lifts the frame and a
 *   different front wheel leans the whole bike, and neither one can kink a fork.
 * - The removable trim is a separate layer. Fenders, shrouds, the seat cowl, the rack and
 *   the kickstand are only ever drawn there. Strip them and they are gone, not revealed,
 *   because they were never part of the metal.
 */

/* --------------------------------------------------------------------- bicycle */

/**
 * The fat tire e-bike: a hardtail. The battery rides along the down tube, the saddle sits
 * high over the rear axle, and the bars come back up at the rider - which is the posture
 * the range lab warns about. It has pedals, so it gets a crank.
 */
const fatTireSprung = (g: Geo) => {
  const bb = at(g, 64, -5);
  const crown = crownOf(g, "fat-tire");
  const headTop = barsOf(g, "fat-tire");
  const cluster = at(g, 62, 50);
  const seatPost = at(g, 60, 70);
  return (
    <>
      {tube(`M${headTop.x + 3} ${headTop.y + 4} L${cluster.x} ${cluster.y - 2}`, 5)}
      {tube(`M${crown.x} ${crown.y} L${bb.x} ${bb.y}`, 5)}
      {tube(`M${cluster.x} ${cluster.y - 2} L${bb.x} ${bb.y}`, 5)}
      {tube(`M${cluster.x} ${cluster.y} L${g.rearAxle.x} ${g.rearAxle.y}`, 3.4)}
      {tube(`M${bb.x} ${bb.y} L${g.rearAxle.x} ${g.rearAxle.y}`, 4.2)}
      {tube(`M${crown.x} ${crown.y} L${headTop.x} ${headTop.y}`, 6)}
      {tube(`M${cluster.x - 2} ${cluster.y - 2} L${seatPost.x} ${seatPost.y + 4}`, 3)}
      {tube(`M${headTop.x} ${headTop.y} L${headTop.x - 6} ${headTop.y - 12}`, 3.4)}
      {tube(
        `M${headTop.x - 6} ${headTop.y - 12} Q${headTop.x - 20} ${headTop.y - 17} ${headTop.x - 30} ${headTop.y - 8}`,
        3.4
      )}
      {crank(bb)}
      {pack(g, g.packAt.x - g.packW / 2, g.packAt.y, g.motorWatts)}
      {controller(g, g.ctrlAt.x, g.ctrlAt.y)}
      {fairings["fat-tire"](g, crown, headTop)}
      {on(g, 20) && seats["fat-tire"](g)}
    </>
  );
};

const fatTireUnsprung = (g: Geo) => {
  const crown = crownOf(g, "fat-tire");
  return <>{stanchion(g, crown, nominalFront(g), 7)}</>;
};

/* ------------------------------------------------------------------ minibike */

/**
 * The mini-bike: small wheels, a long low deck, tall swept bars and a bench seat over the
 * rear wheel. It has a foot peg instead of a crank, which is the distinction the lab warns
 * you about rather than decoration.
 */
const minibikeSprung = (g: Geo) => {
  const crown = crownOf(g, "minibike");
  const headTop = barsOf(g, "minibike");
  const deck = at(g, 64, 26);
  const pivot = at(g, 48, 12);
  return (
    <>
      {tube(`M${crown.x} ${crown.y} L${headTop.x} ${headTop.y}`, 6)}
      {/* the twin rails that make this deck read as long */}
      {tube(`M${crown.x} ${crown.y} L${deck.x} ${deck.y} L${pivot.x - 4} ${pivot.y - 8}`, 5)}
      {tube(`M${crown.x - 3} ${crown.y + 11} L${deck.x - 4} ${deck.y + 13} L${pivot.x - 2} ${pivot.y + 2}`, 4)}
      {tube(`M${g.rearAxle.x} ${g.rearAxle.y} L${pivot.x} ${pivot.y}`, 4.6)}
      {coilShock(at(g, 32, 14), at(g, 44, 40), 3.5)}
      <circle cx={pivot.x} cy={pivot.y} r="3.2" fill="var(--well-deep)" stroke={STRUCT} strokeWidth="1.6" />
      {tube(`M${headTop.x} ${headTop.y} L${headTop.x - 4} ${headTop.y - 20}`, 3.4)}
      {tube(
        `M${headTop.x - 4} ${headTop.y - 20} Q${headTop.x - 18} ${headTop.y - 26} ${headTop.x - 32} ${headTop.y - 18}`,
        3.4
      )}
      {tube(`M${deck.x - 2} ${deck.y + 18} h-11`, 4, FRAME)}
      {pack(g, g.packAt.x - g.packW / 2, g.packAt.y, g.motorWatts)}
      {controller(g, g.ctrlAt.x, g.ctrlAt.y)}
      {fairings.minibike(g, crown, headTop)}
      {on(g, 20) && seats.minibike(g)}
    </>
  );
};

const minibikeUnsprung = (g: Geo) => {
  const crown = crownOf(g, "minibike");
  const f = nominalFront(g);
  return (
    <>
      {/* twin sliders converging on the axle, the way the reference's fork reads */}
      {stanchion(g, { x: crown.x - 3, y: crown.y }, { x: f.x - 3, y: f.y }, 5)}
      {stanchion(g, { x: crown.x + 3, y: crown.y }, { x: f.x + 3, y: f.y }, 5)}
    </>
  );
};

/* ------------------------------------------------------------------- e-moto */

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

/**
 * The dirt bike / e-moto: motorcycle geometry, so a swingarm hinged at a pivot rather than
 * a rear triangle, a shock leaning into that pivot, a flat seat overhanging the rear axle
 * and high wide bars. No crank, because the frame's own note says there are no pedals.
 */
const motoSprung = (g: Geo) => {
  const crown = crownOf(g, "moto");
  const headTop = barsOf(g, "moto");
  const pivot = at(g, 54, 14);
  const peg = at(g, 66, -2);
  return (
    <>
      {tube(`M${crown.x} ${crown.y} L${headTop.x} ${headTop.y}`, 6)}
      {/* the upper spar, from the head tube back to the pivot the shock and swingarm share */}
      {tube(`M${headTop.x + 4} ${headTop.y + 10} L${pivot.x + 16} ${pivot.y - 40} L${pivot.x} ${pivot.y - 2}`, 5)}
      {/* the skid plate line under the pack, which is where a frame like this carries its weight */}
      {tube(`M${crown.x - 2} ${crown.y + 10} L${peg.x + 30} ${peg.y - 26} L${peg.x} ${peg.y}`, 5)}
      {tube(`M${peg.x} ${peg.y} L${pivot.x} ${pivot.y - 2}`, 4)}
      {tube(`M${g.rearAxle.x} ${g.rearAxle.y} L${pivot.x} ${pivot.y}`, 5.2)}
      {coilShock(at(g, 36, 16), at(g, 54, 46), 3.5)}
      <circle cx={pivot.x} cy={pivot.y} r="3.4" fill="var(--well-deep)" stroke={STRUCT} strokeWidth="1.8" />
      {/* the tail rail out over the rear axle - the saddle that rides on it is its own layer */}
      {tube(`M${pivot.x + 14} ${pivot.y - 42} L${g.rearAxle.x + 10} ${g.rearAxle.y - 48}`, 3.4)}
      {tube(`M${headTop.x} ${headTop.y} L${headTop.x - 5} ${headTop.y - 16}`, 3.4)}
      {tube(`M${headTop.x - 5} ${headTop.y - 16} H${headTop.x - 36}`, 3.4)}
      {tube(`M${peg.x} ${peg.y} h-11`, 4, FRAME)}
      {pack(g, g.packAt.x - g.packW / 2, g.packAt.y, g.motorWatts)}
      {controller(g, g.ctrlAt.x, g.ctrlAt.y)}
      {fairings.moto(g, crown, headTop)}
      {on(g, 20) && seats.moto(g)}
    </>
  );
};

const motoUnsprung = (g: Geo) => {
  const crown = crownOf(g, "moto");
  const f = nominalFront(g);
  return (
    <>
      {/* twin stanchions, parallel and thinner - same offset from center at top and bottom */}
      {stanchion(g, { x: crown.x - 4, y: crown.y }, { x: f.x - 4, y: f.y }, 4)}
      {stanchion(g, { x: crown.x + 4, y: crown.y }, { x: f.x + 4, y: f.y }, 4)}
    </>
  );
};

/**
 * One drawing per frame shape, keyed by the `body` a frame names in `src/data/builds.ts`.
 *
 * Typed as a `Record` over the whole union, which is the point: add a frame that names a
 * body nobody has drawn and `npm run typecheck` fails instead of drawing a bicycle and
 * looking plausible. The drawing is the only place a builder can see the frame they picked.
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
 * The bounce is one 2.6s cycle: the frame drops onto the wheels by the picked travel,
 * recovers partway, drops again, and returns to exactly the frame it started from.
 */
export function BuildRig({ label, rig, noScenery }: SceneProps) {
  const r = rig;
  const wheelR = r ? Math.max(30, Math.min(52, (r.tireDiameterIn / REF_D) * REF_R)) : REF_R;
  const frontWheelR = r?.frontTireDiameterIn
    ? Math.max(20, Math.min(52, (r.frontTireDiameterIn / REF_D) * REF_R))
    : wheelR;
  const ground = 182;
  const rearAxle = { x: 86, y: ground - wheelR };
  const frontAxle = { x: 244, y: ground - frontWheelR };
  /*
   * How far the bike leans when the two wheels are different sizes.
   *
   * This is not a stylistic nudge: a frame is a rigid body, so if the front axle drops
   * relative to the rear, the whole bike rotates about the rear axle by the angle that
   * difference subtends over the wheelbase. A 29er out back and an 8.5" wheel up front
   * is 32 units of drop across 158 of wheelbase, which is 11.7 degrees - enough to put
   * the head tube through the ground, which is exactly what it does on the real bike.
   */
  const wheelbase = frontAxle.x - rearAxle.x;
  const tiltDeg = r?.frontTireDiameterIn
    ? (Math.asin(Math.max(-1, Math.min(1, (wheelR - frontWheelR) / wheelbase))) * 180) / Math.PI
    : 0;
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
  /* Mod values: visual changes for hypothetical mods. */
  const shunt = r?.shunt ?? 0;
  const cooling = r?.cooling ?? 0;
  const aero = r?.aero ?? 0;
  const field = r?.field ?? 0;
  const batteryCooling = r?.batteryCooling ?? 0;
  const drivetrain = r?.drivetrain ?? 0;
  const weight = r?.weight ?? 0;
  /* Field weakening spins the wheel faster - the motor is pushing past its voltage limit.
     The throttle sticker asks for a rate outright instead, where zero means parked. */
  const spinPct = r?.spin;
  const spinning = spinPct === undefined || spinPct > 0;
  const wheelSpinDur = (spinPct ?? field) > 0 ? Math.max(0.4, 1 - (spinPct ?? field) / 100) : 1;
  /* Battery height scales with watt-hours: base 20, max 30 (1.5x), extending downwards */
  const packH = r ? Math.min(30, 20 + (Math.sqrt(Math.max(0, r.wattHours)) - 22) / 2.5) : 20;
  const bodyId = r ? r.body : "fat-tire";
  const motorKind = r?.motorKind ?? "hub";
  /*
   * Where each body puts its hardware, in the same axle-relative space the art is drawn
   * against. The mid-drive hangs off the swingarm pivot or the bottom bracket - never on
   * top of the wheel it is meant to be driving - and the pack and the board ride where a
   * frame like that actually carries them.
   */
  const ANCHORS: Record<FrameBody, { drive: Point; pack: Point; ctrl: Point }> = {
    "fat-tire": { drive: { x: 150, y: rearAxle.y + 5 }, pack: { x: 182, y: rearAxle.y - 36 }, ctrl: { x: 130, y: rearAxle.y - 44 } },
    minibike: { drive: { x: 134, y: rearAxle.y - 12 }, pack: { x: 118, y: rearAxle.y - 38 }, ctrl: { x: 150, y: rearAxle.y - 30 } },
    moto: { drive: { x: 140, y: rearAxle.y - 14 }, pack: { x: 176, y: rearAxle.y - 52 }, ctrl: { x: 108, y: rearAxle.y - 42 } },
  };
  const anchor = ANCHORS[bodyId];
  const drive: Point = anchor.drive;
  /* The cooling hardware follows the motor, whichever end of the bike it is on. */
  const motorAt = motorKind === "mid" ? drive : rearAxle;
  const motorR = motorKind === "mid" ? Math.max(9, Math.min(17, 8 + (r?.motorWatts ?? 750) / 900)) : hubR;

  const g: Geo = {
    rearAxle,
    frontAxle,
    wheelR,
    frontWheelR,
    ground,
    packW,
    packH,
    packTone,
    packAt: anchor.pack,
    ctrlAt: anchor.ctrl,
    ctrlW,
    drop,
    rearDrop,
    rearShock: r?.rearShock ?? false,
    shunt,
    motorWatts: r?.motorWatts,
    drive,
    motorKind,
    weight,
    coolingLevel: cooling,
    aeroLevel: aero,
    batteryCooling,
    drivetrain,
    sprocket: r?.sprocketTeeth,
    chainring: r?.chainringTeeth,
  };
  const body = BODIES[bodyId];

  /*
   * The motor and its heat, drawn once and then hung on whichever end of the bike it
   * belongs to. A hub is the wheel, so it stays outside the bounce; a mid-drive is bolted
   * to the frame, so it travels with it. Thermal: the tone gets redder as the watts climb
   * or when field weakening is active, because both of those are the motor being asked for
   * more than it wants to give.
   */
  const motorHeat = r ? Math.min(1, (r.motorWatts + (field ?? 0) * 50) / 9000) : 0;
  const motorTone = motorHeat > 0.3
    ? `color-mix(in oklab, ${DANGER} ${motorHeat * 60}%, ${VOLT})`
    : VOLT;
  const motorArt =
    motorKind === "mid" ? (
      midDrive(g, r?.motorWatts ?? 750, motorTone, hubGlow)
    ) : (
      <>
        <circle cx={rearAxle.x} cy={rearAxle.y} r={hubR + 9} fill={motorTone} opacity={hubGlow * 0.28 + motorHeat * 0.15} filter="url(#hub-glow)" />
        <circle cx={rearAxle.x} cy={rearAxle.y} r={hubR} fill="var(--well-deep)" stroke={motorTone} strokeWidth="2.6" opacity={0.5 + hubGlow * 0.5}>
          {hubGlow > 0.55 && (
            <animate attributeName="stroke-width" values="2.6;4.5;2.6" dur="1.7s" repeatCount="indefinite" calcMode="spline" keySplines="0.4 0 0.6 1; 0.4 0 0.6 1" />
          )}
        </circle>
        <circle cx={rearAxle.x} cy={rearAxle.y} r="3.2" fill={motorTone} />
      </>
    );
  /* Cooling hardware, wherever the motor ended up. */
  const coolingArt = (
    <>
      {cooling > 0 && cooling < 60 && (
        <g stroke={CYAN} strokeWidth="1.4" opacity={0.4 + cooling / 200} strokeLinecap="round">
          {[-12, -6, 0, 6, 12].map((offset) => (
            <line key={offset} x1={motorAt.x + offset} y1={motorAt.y - motorR - 2} x2={motorAt.x + offset} y2={motorAt.y - motorR - 6 - cooling / 20} />
          ))}
        </g>
      )}
      {cooling >= 60 && (
        <g>
          <circle cx={motorAt.x - 8} cy={motorAt.y} r="5" fill={`color-mix(in oklab, ${INFO} 40%, transparent)`} stroke={INFO} strokeWidth="1.2" opacity={0.6 + cooling / 200} />
          <circle cx={motorAt.x + 8} cy={motorAt.y} r="5" fill={`color-mix(in oklab, ${INFO} 40%, transparent)`} stroke={INFO} strokeWidth="1.2" opacity={0.6 + cooling / 200} />
          <path d={`M${motorAt.x - 3} ${motorAt.y} Q${motorAt.x} ${motorAt.y - 8} ${motorAt.x + 3} ${motorAt.y}`} fill="none" stroke={INFO} strokeWidth="1.4" opacity="0.5" />
          {cooling >= 80 && (
            <>
              <circle cx={motorAt.x - 8} cy={motorAt.y - 2} r="1.2" fill={INFO} opacity="0.7">
                <animate attributeName="cy" values={`${motorAt.y - 2};${motorAt.y - 6};${motorAt.y - 2}`} dur="1.5s" repeatCount="indefinite" />
                <animate attributeName="opacity" values="0.7;0.2;0.7" dur="1.5s" repeatCount="indefinite" />
              </circle>
              <circle cx={motorAt.x + 8} cy={motorAt.y + 2} r="1" fill={INFO} opacity="0.6">
                <animate attributeName="cy" values={`${motorAt.y + 2};${motorAt.y - 4};${motorAt.y + 2}`} dur="1.8s" repeatCount="indefinite" />
                <animate attributeName="opacity" values="0.6;0.1;0.6" dur="1.8s" repeatCount="indefinite" />
              </circle>
            </>
          )}
        </g>
      )}
    </>
  );
  /* Vents under the pack, drawn where this body actually carries the pack. */
  const packVents = batteryCooling > 0 && (
    <g stroke={INFO} strokeWidth="1.2" opacity={0.5 + batteryCooling / 50} strokeLinecap="round">
      {[0, 8, 16, 24].map((offset) => (
        <line
          key={offset}
          x1={g.packAt.x - g.packW / 2 + 4 + offset * ((g.packW - 8) / 32)}
          y1={g.packAt.y + g.packH + 1}
          x2={g.packAt.x - g.packW / 2 + 4 + offset * ((g.packW - 8) / 32)}
          y2={g.packAt.y + g.packH + 4 + batteryCooling / 12}
        />
      ))}
    </g>
  );
  /* The wind hardware belongs to the bars, so it is placed from the steering head rather
     than from the axle — the head tube leans back from the wheel by the frame's rake. */
  const bars = barsOf(g, bodyId);

  return (
    <svg viewBox={noScenery ? "24 40 276 152" : "0 0 320 200"} role="img" aria-label={label}>
      <title>{label}</title>
      <defs>
        <GlowFilter id="hub-glow" stdDeviation={4} />
        <linearGradient id="sky-gradient" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="var(--info)" stopOpacity="0.15" />
          <stop offset="100%" stopColor="var(--cyan)" stopOpacity="0.05" />
        </linearGradient>
      </defs>

      {/* Outdoor scene background, which the sticker drops: at 182px wide a sun and three rows
          of trees are mush, and the crop above already excludes the sky they live in. */}
      {!noScenery && (
        <>
      <rect x="0" y="0" width="320" height="200" fill="url(#sky-gradient)" />
      
      {/* Sun */}
      <circle cx="280" cy="35" r="18" fill="var(--volt)" opacity="0.6" />
      <circle cx="280" cy="35" r="12" fill="var(--volt)" opacity="0.8" />
      
      {/* Moving clouds */}
      <g opacity="0.5">
        <g>
          <animateTransform attributeName="transform" type="translate" values="0 0;-400 0" dur="20s" repeatCount="indefinite" />
          {band(200, 400).map((x, i) => (
            <g key={`cloud-${i}`} transform={`translate(${x}, ${25 + (i % 2) * 10})`}>
              <ellipse cx="0" cy="0" rx="15" ry="8" fill="var(--line-soft)" opacity="0.7" />
              <ellipse cx="12" cy="0" rx="12" ry="7" fill="var(--line-soft)" opacity="0.7" />
              <ellipse cx="-10" cy="2" rx="10" ry="6" fill="var(--line-soft)" opacity="0.7" />
            </g>
          ))}
        </g>
      </g>
      
      {/* Moving scenery - trees and bushes scrolling past */}
      <g opacity="0.4">
        {/* Far background trees - slow movement */}
        <g>
          <animateTransform attributeName="transform" type="translate" values="0 0;-320 0" dur="12s" repeatCount="indefinite" />
          {band(80, 320).map((x, i) => (
            <g key={`far-${i}`} transform={`translate(${x}, 40)`}>
              <path d={`M0 0 L-8 20 L8 20 Z`} fill="var(--art-2)" opacity="0.3" />
              <rect x="-1" y="20" width="2" height="8" fill="var(--art-3)" opacity="0.3" />
            </g>
          ))}
        </g>
        
        {/* Mid-ground trees - medium speed, one row per 100 units, so 300 of travel is exactly three */}
        <g>
          <animateTransform attributeName="transform" type="translate" values="0 0;-300 0" dur="8s" repeatCount="indefinite" />
          {band(100, 300).map((x, i) => (
            <g key={`mid-${i}`} transform={`translate(${x}, 50)`}>
              <ellipse cx="0" cy="0" rx="12" ry="18" fill="var(--art-2)" opacity="0.4" />
              <rect x="-2" y="18" width="4" height="12" fill="var(--art-3)" opacity="0.4" />
            </g>
          ))}
        </g>
        
        {/* Foreground bushes - fast movement */}
        <g>
          <animateTransform attributeName="transform" type="translate" values="0 0;-300 0" dur="5s" repeatCount="indefinite" />
          {band(60, 300).map((x, i) => (
            <ellipse key={`bush-${i}`} cx={x} cy="170" rx="8" ry="6" fill="var(--art-2)" opacity="0.5" />
          ))}
        </g>
      </g>
        </>
      )}

      <path d={`M0 ${ground} H320`} stroke={FRAME} strokeWidth="1.6" />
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
        The bike, pitched about the rear axle by whatever the two wheels differ by.

        The rotation gets a group of its own because `animateTransform` *replaces* the
        transform on the node it is attached to rather than adding to it. The day the
        bounce went onto the same node as the tilt, every bike with suspension travel
        stopped leaning: the animation won on frame one and the frame snapped back level.
        Inside it the sprung mass rides the bounce and the fork lowers do not, which is
        what makes picked travel read as the body settling rather than the whole bike
        hopping.
      */}
      <g transform={tiltDeg ? `rotate(${tiltDeg.toFixed(2)} ${rearAxle.x} ${rearAxle.y})` : undefined}>
        {/* Phase wires from the controller to wherever the motor actually is. They leave
            the box it is drawn in, so a body that carries the board somewhere else cannot
            print wires that start in mid-air. */}
        <g opacity="0.5">
          {[0, 1, 2].map((i) => (
            <path
              key={i}
              d={`M${g.ctrlAt.x + 3 + i * 4} ${g.ctrlAt.y + 14.5} Q${(g.ctrlAt.x + motorAt.x) / 2} ${
                motorAt.y - 14 + i * 3
              } ${motorAt.x - motorR + i * 2} ${motorAt.y + i * 2}`}
              fill="none"
              stroke={[DANGER, VOLT, CYAN][i]}
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          ))}
        </g>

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
          {motorKind === "mid" && motorArt}
          {motorKind === "mid" && coolingArt}
          {packVents}
        </g>

        {body.unsprung(g)}
        {motorKind === "hub" && motorArt}
        {motorKind === "hub" && coolingArt}

        {/*
          Aero: a shield bolted to the steering head, and the air coming off it. Everything
          here is measured from `bars` because that is where a screen actually mounts - off
          the axle it drifts forward into empty air, and off the head tube it leans with the
          rake. The streamlines run front-to-back because that is which way the air moves
          relative to a bike going forward; an arrow the other way tells the reader a lie.
        */}
        {aero > 0 && (
          <>
            <path
              d={`M${bars.x - 8} ${bars.y + 4} Q${bars.x + 8} ${bars.y - 18 - aero / 4} ${bars.x + 28} ${bars.y - 14}`}
              fill={`color-mix(in oklab, ${CYAN} 30%, transparent)`}
              stroke={CYAN}
              strokeWidth="2.5"
              opacity={0.5 + aero / 100}
              strokeLinecap="round"
            />
            <g opacity={0.6 + aero / 100}>
              {WIND.map((s, i) => (
                <path
                  key={i}
                  d={`M${bars.x + s.in} ${bars.y + s.y} Q${bars.x + s.cx} ${bars.y + s.cy} ${bars.x + s.out} ${bars.y + s.oy}`}
                  fill="none"
                  stroke={CYAN}
                  strokeWidth={s.w}
                  strokeDasharray={s.dash}
                  strokeLinecap="round"
                >
                  <animate attributeName="stroke-dashoffset" values="0;-20" dur={s.dur} repeatCount="indefinite" />
                </path>
              ))}
              {aero >= 25 &&
                WIND.map((s, i) => (
                  <path
                    key={i}
                    d={`M${bars.x + s.out + 7} ${bars.y + s.oy - 3.5} L${bars.x + s.out} ${bars.y + s.oy} L${bars.x + s.out + 7} ${bars.y + s.oy + 3.5}`}
                    fill="none"
                    stroke={CYAN}
                    strokeWidth={2 - i * 0.25}
                    strokeLinecap="round"
                  />
                ))}
            </g>
          </>
        )}
      </g>

      <circle cx={frontAxle.x} cy={frontAxle.y} r="3.2" fill={STEEL} />
    </svg>
  );
}
