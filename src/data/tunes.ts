/**
 * What can be tuned on the bike as it stands, with nothing bought: suspension clicks, chain,
 * tire pressure, handlebar height, and the controller's and the battery's own settings. Parts are picked in Build, add-ons in Mods.
 *
 * The tire pressure figures are a published bench test. Everything else is a game setting:
 * the direction is right, the size of it is not a measurement.
 */
export interface Tune {
  /** Suspension, in clicks out of 20. 10 is how it arrives. */
  preload: number;
  compression: number;
  rebound: number;
  /** Up and down play in the middle of the chain, millimetres. */
  slackMm: number;
  /** How far the rear wheel points off straight, millimetres at the sprocket. */
  alignMm: number;
  lube: LubeId;
  psi: number;
  /** Handlebar height against how it arrives, millimetres. */
  barMm: number;
  /** Share of the controller's launch current that is used, percent. Never above its rating. */
  launch: number;
  /** Controller speed limit in mph. 0 is off, -1 leaves the controller's own. */
  limitMph: number;
  /** Field weakening, percent. */
  field: number;
  /** Share of the controller's battery current that is used, percent. Never above its rating. */
  power: number;
  /** Slowing on the motor when the throttle is let go, percent. */
  regen: number;
  /** Seconds from opening the throttle to full power. */
  ramp: number;
  /** How full the pack is charged, percent. */
  chargePct: number;
  /** Where the pack stops, volts per cell. The dial does not go under 3.0. */
  cutoffV: number;
  /** Between the strongest and the weakest cells, millivolts. */
  balanceMv: number;
  /** How warm the pack is at the start, Fahrenheit. */
  packF: number;
}
export type LubeId = "dry" | "oiled" | "fresh";
export type TuneNumber = Exclude<keyof Tune, "lube">;

/** As the bike arrives. Every build's printed figures are measured here. */
export const TUNE_STOCK: Tune = {
  preload: 10,
  compression: 10,
  rebound: 10,
  slackMm: 40,
  alignMm: 2,
  lube: "oiled",
  psi: 30,
  barMm: 0,
  launch: 100,
  limitMph: -1,
  field: 0,
  power: 100,
  regen: 0,
  ramp: 0,
  chargePct: 90,
  cutoffV: 3.2,
  balanceMv: 30,
  packF: 75,
};

export interface TuneDial {
  label: string;
  does: string;
  min: number;
  max: number;
  step: number;
}

export const TUNE_DIALS: Record<TuneNumber, TuneDial> = {
  preload: { label: "Preload", does: "More holds the bike up on big jumps. Less rides softer.", min: 0, max: 20, step: 1 },
  compression: { label: "Compression", does: "More stays flat in corners and holds a line on dirt. Less soaks up bumps.", min: 0, max: 20, step: 1 },
  rebound: { label: "Rebound", does: "More settles faster after a landing. Less springs back quicker.", min: 0, max: 20, step: 1 },
  slackMm: { label: "Chain slack", does: "Best near 30 mm here. Too tight drags, too loose slaps. Your own bike's number is in its manual.", min: 10, max: 60, step: 1 },
  alignMm: { label: "Wheel off straight", does: "0 is straight. A crooked wheel wastes power and wears the chain.", min: 0, max: 6, step: 0.5 },
  psi: { label: "Tire pressure", does: "More rolls farther. Less grips better on dirt and wet roads. Stay inside the range printed on your tire.", min: 20, max: 60, step: 1 },
  barMm: { label: "Handlebar height", does: "Higher leans farther and turns quicker. Lower tucks you out of the wind for more speed.", min: -30, max: 60, step: 10 },
  launch: { label: "Launch strength", does: "Share of the controller's launch current. Less is easier to hold off the line.", min: 40, max: 100, step: 5 },
  limitMph: { label: "Speed limit", does: "0 turns it off. Legal limits depend on where you ride.", min: 0, max: 120, step: 5 },
  field: { label: "Field weakening", does: "Spins the motor past its normal top speed. Adds heat and gives up some pull.", min: 0, max: 30, step: 1 },
  power: { label: "Power limit", does: "Share of the controller's battery current. Less is calmer at speed and easier on the pack.", min: 40, max: 100, step: 5 },
  regen: { label: "Motor braking", does: "Slows the bike when you let go of the throttle, and puts a little charge back.", min: 0, max: 100, step: 10 },
  ramp: { label: "Soft start", does: "Seconds until full power. Longer spins the tire less on dirt and wet roads.", min: 0, max: 1, step: 0.1 },
  chargePct: { label: "Charge to", does: "100 goes fastest and farthest. Stopping at 80 or 90 day to day is easier on the cells.", min: 60, max: 100, step: 5 },
  cutoffV: { label: "Low cutoff per cell", does: "Lower rides farther. Higher stops sooner and is easier on the cells. On a real pack, use the cell maker's number.", min: 3, max: 3.5, step: 0.05 },
  balanceMv: { label: "Cell difference", does: "The gap between the strongest and weakest cells. A long balance charge closes it. 0 is best.", min: 0, max: 100, step: 5 },
  packF: { label: "Battery temperature", does: "A cold pack is weak and runs out sooner. Around 90 is best. Stay inside the range your pack's maker prints.", min: 40, max: 110, step: 5 },
};

export const LUBES: { id: LubeId; label: string; note: string; loss: number }[] = [
  { id: "dry", label: "Dry", note: "Loses the most power", loss: 0.04 },
  { id: "oiled", label: "Oiled", note: "How it arrives", loss: 0.012 },
  { id: "fresh", label: "Clean and oiled", note: "Loses the least", loss: 0.004 },
];

/** One tap suspension settings. Players can still move each one after. */
export const SUSPENSION_PRESETS = [
  { id: "stock", label: "Stock", note: "Middle of everything", preload: 10, compression: 10, rebound: 10 },
  { id: "city", label: "City", note: "Soft over bumps", preload: 7, compression: 4, rebound: 8 },
  { id: "jumps", label: "Jumps", note: "Takes the hardest landings", preload: 17, compression: 12, rebound: 14 },
  { id: "track", label: "Race track", note: "Firm in corners", preload: 12, compression: 18, rebound: 15 },
];

/** Schwalbe Marathon Plus bench figures: rolling resistance 0.0110 at 30 psi, 0.0071 at 75 psi. */
export const PRESSURE = { refPsi: 30, testPsi: 75, testFactor: 0.0071 / 0.011 };
