/**
 * The tuning bench's vocabulary: the bike it opens with, what the visitor is chasing, and
 * the controls that move it.
 *
 * The controls carry no physics. Each one names an input the existing model already reads,
 * so the tuning lab cannot quietly become a second opinion about the same bike. The wording
 * lives beside the control, in ordinary leaves the shop can reword from a phone.
 *
 * The two wall figures in `TUNE_LIMITS` are measurements, not promises. `scripts/check-builds.mjs`
 * re-runs the sweep that produced them and fails if the table and the model have drifted apart.
 */
import { buildSeries } from "./builds";

export const TUNE_STOCK = {
  motorId: "bafang-bbs02",
  controllerId: "bbs02-stock",
  wheelId: "w26",
  frontWheelId: null,
  sprocketId: null,
  batteryId: null,
  frameId: "fat-tire",
  suspId: "f80",
  series: 13,
  ampHours: 12.8,
  cruiseMph: 20,
  weightLb: 205,
  budgetUsd: 1800,
  pressurePsi: 30,
  postureId: "upright",
  ratioMult: 1,
  textureId: "slick",
};

/** The envelopes and measured ceilings every other file shares. */
export const TUNE_LIMITS = {
  /** 50 km/h, the ECE-R75 marking Schwalbe prints on its speed-rated e-bike casings. */
  tireRatingMph: 31,
  /** US Class 3 assist cutoff, the highest of the three classes. */
  classTopMph: 28,
  /** Below this many mph is nothing a rider can feel, never mind measure. */
  deadMph: 0.15,
  /** The pressure band the drag covers, and the bench reading the wheel table is treated as. */
  pressureMinPsi: 20,
  pressureMaxPsi: 75,
  pressureRefPsi: 30,
  /** Schwalbe Marathon Plus bench figures: 0.0110 at 30 psi, 0.0071 at 75 psi. */
  pressureBestFactor: 0.0071 / 0.011,
  /** Total-reduction band. Wider than a shop ring collection; the teeth readout is arithmetic, not a sale listing. */
  gearMinMult: 0.62,
  gearMaxMult: 1.8,
  /**
   * The best rating-clean combination in the parts table, measured through the model itself:
   * limiter off, best posture, best pressure, lightest rider, biggest listed pack.
   * The gate re-derives them. A dial may ask past them; that is what the wall card is for.
   *
   * The miles were re-measured 2026-12-09 when the labs stopped offering pedal assist. The
   * old figure credited legs the shop's tuned bikes do not use, so it was roughly three times
   * what throttle alone can reach. Speed and torque did not move: assist never entered those.
   *
   * Power and the miles moved again on 2026-12-10, when the labs started naming the packs shops
   * actually sell. That put 22S, 29S and 30S on the ladder - the 81V, 108V and 112V cases - and two
   * controllers in the table survive a 30S charge voltage, so the best rating-clean bike is bigger
   * than the one the old ladder could describe. The capacity ceiling moved with it, because the
   * biggest shelf case is 80Ah. Nothing here was chosen: the gate sweeps the parts table at the top
   * of every drag and prints what the model measures.
   */
  wallMph: 104.2,
  wallNm: 3444,
  wallHp: 56.7,
  wallMiles: 730,
  wallAsOf: "2026-12-10",
};

/** The four questions a visitor can bring to the bench. */
export type TuneObjectiveId = "speed" | "torque" | "power" | "range";

export interface TuneObjective {
  figure: "mph" | "launchNm" | "peakHp" | "rangeMiles";
  min: number;
  max: number;
  start: number;
  step: number;
  wall: number;
}

/**
 * The dials, in the order the four questions are asked.
 *
 * `max` has to sit above `wall`, or the wall card is dead: the dial would stop short of the
 * ceiling and nobody could ask past it to be told what the parts list can actually do. The bands
 * were raised in step with the 2026-12-10 re-measure for the two figures that overtook them.
 */
export const TUNE_OBJECTIVES: Record<TuneObjectiveId, TuneObjective> = {
  speed: { figure: "mph", min: 10, max: 150, start: 45, step: 1, wall: TUNE_LIMITS.wallMph },
  torque: { figure: "launchNm", min: 20, max: 4000, start: 200, step: 10, wall: TUNE_LIMITS.wallNm },
  power: { figure: "peakHp", min: 1, max: 60, start: 5, step: 0.5, wall: TUNE_LIMITS.wallHp },
  range: { figure: "rangeMiles", min: 10, max: 800, start: 100, step: 10, wall: TUNE_LIMITS.wallMiles },
};

export type TuneTier = "setting" | "part";
export type TuneControlKind = "pick" | "drag";

export interface TuneControl {
  /** Stable key: paths in the overlay are addressed through it. */
  id: string;
  /** `setting` is free and comes first in the recipe; `part` is something on the parts list. */
  tier: TuneTier;
  kind: TuneControlKind;
  label: string;
  does: string;
  verdict: string;
  source: string;
}

/**
 * The parameter sheet, in the order a FarDriver-style screen presents it.
 *
 * Groups are objects, not arrays: the overlay addresses `tunes.controls.pack.series.label`,
 * so reordering the controls on screen never silently repoints an edit onto another row.
 */
export const TUNE_CONTROLS = {
  pack: {
    battery: {
      id: "battery",
      tier: "part",
      kind: "pick",
      label: "Battery pack",
      does: "Name a pack a shop sells. The voltage and capacity drags move to its numbers, and the bill uses its price where one is published.",
      verdict:
        "A brand does not make a bike faster. What changes is the cell count and the amp-hours, plus a case that bolts in and a price you can check. Picking none leaves the pack on the ladder.",
      source: "The batteryPacks table, transcribed from the shop's own listing sheet. Series counts are the rung whose charge voltage matches the number on the case.",
    },
    series: {
      id: "series",
      tier: "part",
      kind: "drag",
      label: "Pack voltage",
      does: "Move to the next size in the shop's pack ladder, rather than inventing a cell count nobody sells.",
      verdict:
        "Volts set the motor's rpm ceiling. They are also what kills a controller: a full 14S pack sits at 58.8V, and a box rated to 55V never sees the 52V printed on the label.",
      source: "The pack ladder in packs.ts; 4.2V per cell at full charge against the controller's own rating.",
    },
    ampHours: {
      id: "ampHours",
      tier: "part",
      kind: "drag",
      label: "Pack capacity",
      does: "Add ampere-hours: more cells in parallel, more distance, and less voltage lost inside the pack under load.",
      verdict:
        "Capacity is the range lever. It is not a top-speed lever once the pack's internal resistance has bottomed out, which is why a huge battery makes a bike go farther rather than faster.",
      source: "The build lab's capacity drag, 4-60Ah. Internal resistance comes from the same packResistance() the build lab uses.",
    },
    batteryAmps: {
      id: "batteryAmps",
      tier: "part",
      kind: "drag",
      label: "Battery current limit",
      does: "Ask the pack for more current, either by programming a box that allows it or by fitting one that can.",
      verdict:
        "This caps power, not rpm. If the bike was already against its voltage ceiling, the extra amps buy acceleration and heat and very few mph. The pack, its board and the connectors all have to agree.",
      source: "The listed controllers run from 20A to 140A from the pack; the drag reaches the limits lab's 200A envelope.",
    },
  },
  drive: {
    motor: {
      id: "motor",
      tier: "part",
      kind: "pick",
      label: "Motor",
      does: "Choose from every motor in the build lab, from a 500W geared hub to an 8kW direct-drive wheel. The current box and pack stay if they can run the kit; otherwise its stock box and the nearest valid pack follow.",
      verdict:
        "The wattage on a motor box is a rating, not an input. The model uses the winding's rpm-per-volt, its resistance and the reduction behind it, which is why two motors with the same printed watts need not behave alike.",
      source: "The dated public-listing estimates in builds.ts. No new motor or performance figure has been invented for this lab.",
    },
    controller: {
      id: "controller",
      tier: "part",
      kind: "pick",
      label: "Controller",
      does: "Choose a stock box or one of the app-programmable units, and the model follows its current and voltage ratings.",
      verdict:
        "A bigger controller cannot exceed its own voltage rating, and it cannot give the windings more current than the pack can feed. Every candidate the hint engine suggests keeps both ratings intact.",
      source: "The controllers table: nine listed boxes, from the stock 30A unit to the ND96260.",
    },
    phaseAmps: {
      id: "phaseAmps",
      tier: "part",
      kind: "drag",
      label: "Phase current limit",
      does: "Raise the current the windings carry, within the envelope the limits lab already teaches.",
      verdict:
        "This is launch torque and peak power, and it is the figure that makes a bike feel different at a traffic light. The motor's heat is the bill, and no current limit here sizes a fuse or a cable.",
      source: "The limits lab's 10-300A phase envelope; torque per amp comes from the motor's own kv, unchanged.",
    },
    gear: {
      id: "gear",
      tier: "part",
      kind: "drag",
      label: "Sprockets",
      does: "Move the total reduction. Where the kit's stock ring and cog are published, the readout names the tooth swap beside that same ratio.",
      verdict:
        "A bigger ring makes the wheel turn further per motor turn, so the rpm ceiling lands at a higher road speed and every newton-metre at the wheel gets more expensive. At the ends of this drag, a teeth readout is arithmetic rather than a part anyone sells.",
      source: "The BBS02's 44T ring and 16T cog, the pairing already printed on this site. Other kits show the ratio directly rather than guess their tooth counts.",
    },
    limiter: {
      id: "limiter",
      tier: "setting",
      kind: "drag",
      label: "Speed limiter",
      does: "Reprogram the controller's speed cut with the cable and the laptop, or have a shop do it.",
      verdict:
        "This changes a setting, not a machine. The bike may already be able to do the number on the right; the map was refusing to ask for it. The legal cutoff belongs to where you ride, not to this model.",
      source: "The controller's own entry in the parts table ships a 25 mph cut.",
    },
  },
  rolling: {
    wheel: {
      id: "wheel",
      tier: "part",
      kind: "pick",
      label: "Wheel and tire",
      does: "Choose from all eight wheels and tires in the build lab, with their outer diameter and rolling resistance.",
      verdict:
        "Wheel size is gearing you can roll. It also moves the speedometer, and it is the one control here that can fail physically rather than mathematically: check the frame and the fender before ordering a rim.",
      source: "The wheel table: inflated outer diameter and rolling-resistance coefficient, not the wheel's marketing size.",
    },
    pressure: {
      id: "pressure",
      tier: "setting",
      kind: "drag",
      label: "Tire pressure",
      does: "Change the casing's rolling resistance across the measured pressure band, keeping the same wheel and tread.",
      verdict:
        "Rolling resistance is real and measured, and it is a range tune masquerading as a speed tune. What you give up is the contact patch, which is the only grip the bike has. Stay inside the tire and rim maker's pressure rating.",
      source: "Schwalbe Marathon Plus bench measurement: CRR 0.0110 at 30 psi against 0.0071 at 75 psi.",
    },
    texture: {
      id: "texture",
      tier: "part",
      kind: "pick",
      label: "Tire tread",
      does: "Swap the tread pattern. Knobbies grip dirt and drink range; slicks roll free and slide on wet paint.",
      verdict:
        "The tread is the part of the tire that touches the road, and every block you add is energy the motor has to replace. The wheel table's rolling-resistance number is measured on a smooth casing; the texture multiplier is what the tread adds on top.",
      source: "Published rolling-resistance comparisons across the four common e-bike tread patterns.",
    },
    frame: {
      id: "frame",
      tier: "part",
      kind: "pick",
      label: "Frame clearance",
      does: "Pick the frame whose rear triangle and fork have to clear the tire you chose.",
      verdict:
        "Clearance belongs to the frame, not the wheel. The second figure is the largest tire that goes round without rubbing; the arithmetic cannot split the difference.",
      source: "The frame table's maxTireIn. A hint engine that suggests a tire the frame cannot clear is describing a bike that does not exist.",
    },
  },
  rider: {
    posture: {
      id: "posture",
      tier: "setting",
      kind: "pick",
      label: "Riding position",
      does: "Move the rider, not the bike: drop the torso and the arms out of the wind.",
      verdict:
        "Air is the only force that grows faster than the speed it resists, so at the top of the range this is the cheapest mph on the sheet. It is also the least durable one, because it stops working the moment you sit up.",
      source: "Drag area from the speed lab's own posture choices: 0.55m² upright, 0.46 leaning in, 0.34 tucked.",
    },
    weight: {
      id: "weight",
      tier: "part",
      kind: "drag",
      label: "Total weight",
      does: "Change rider and machine together, inside the build lab's 120-400 lb envelope.",
      verdict:
        "Weight barely moves flat-ground top speed, because at speed the bike is fighting air rather than gravity. Where it pays is hills, launch and stopping distance.",
      source: "The same total-weight envelope the build lab uses. It is not a promise that a bike and rider can weigh less than their parts.",
    },
    cruiseMph: {
      id: "cruiseMph",
      tier: "setting",
      kind: "drag",
      label: "Range speed",
      does: "Set the speed every distance figure is measured at. It is your ask, not an output of the model.",
      verdict:
        "Range is only comparable at the same speed. This one never moves by itself: if the bike cannot hold it, the distance figure is empty and the card says why rather than quietly measuring an easier ride.",
      source: "The build lab's 8-55 mph cruise-speed envelope.",
    },
  },
} as const satisfies Record<string, Record<string, TuneControl>>;

/** The three drag-area numbers the speed lab already runs on, owned here so the tuning sheet has a picker. */
export const TUNE_POSTURES = [
  { id: "upright", label: "Upright", cda: 0.55 },
  { id: "lean", label: "Leaning in", cda: 0.46 },
  { id: "tuck", label: "Tucked / bar ends", cda: 0.34 },
];

/**
 * Tire textures and their rolling resistance multipliers.
 *
 * The wheel table's `crr` is measured on a smooth street casing. Knobbies, dual-sport and
 * super-motor treads all scrub more energy into the road, so the model multiplies the base
 * figure by the texture factor. Slicks are the reference (1.0); everything else costs range.
 */
export const TUNE_TEXTURES = [
  { id: "knobby", label: "Knobbies", factor: 1.45, note: "Tall blocks for dirt and loose ground. The grip is real, and so is the drag." },
  { id: "dual", label: "Dual sport", factor: 1.25, note: "Small knobs with a continuous center ridge. A compromise that leans toward pavement." },
  { id: "supermoto", label: "Super motor", factor: 1.12, note: "Low profile tread, mostly street. The name comes from the motorcycle class, not a marketing claim." },
  { id: "slick", label: "Slicks", factor: 1.0, note: "No tread at all. The least rolling resistance a tire can have, and the least wet-weather grip." },
];

export type TireTextureId = (typeof TUNE_TEXTURES)[number]["id"];

/** Every control, in screen order. The model and the sheet both read this list. */
export const TUNE_CONTROL_LIST: TuneControl[] = Object.values(TUNE_CONTROLS).flatMap((group) => Object.values(group));

/** The pack sizes this bike is allowed to be built with, matching the build lab exactly. */
export const TUNE_SERIES: number[] = [...buildSeries];
