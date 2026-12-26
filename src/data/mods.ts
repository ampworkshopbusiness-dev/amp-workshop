/**
 * Bolt-on mods: extra hardware for speed and power, on top of the parts picked in Build.
 * Settings that need no hardware live in `tunes.ts`.
 *
 * What each one gives is a game figure, not a dyno sheet. A price is printed only where there
 * was a listing to take it from.
 *
 * Raising a controller past its rated current is left out on purpose (owner's decision):
 * it can burn up a controller or a pack, and the terms say nothing here authorizes it.
 */
export type ModId = "fairing" | "discs" | "lighten" | "winding" | "second" | "cells" | "wiring" | "bearings";
/** Level fitted for each mod. 0 is none. */
export type Mods = Record<ModId, number>;

export interface ModLevel {
  label: string;
  includes: string;
  price?: { min: number; max: number };
  /** Share of the air drag it takes away. */
  air?: number;
  /** Pounds added, or taken off when negative. */
  lb?: number;
  /** Motor turns faster per volt, by this share. */
  kv?: number;
  /** A second motor and controller, as a share of the first. */
  motor?: number;
  /** Shares of the pack's, the motor wiring's and the wheels' losses taken away. */
  pack?: number;
  wire?: number;
  roll?: number;
  /** Gear score the ride asks for. The garage shows it either way. */
  gear?: number;
}

export interface Mod {
  id: ModId;
  label: string;
  does: string;
  warning: string;
  severity: "caution" | "danger";
  /** Level 0 is stock. */
  levels: ModLevel[];
}

export const MODS: Record<ModId, Mod> = {
  fairing: {
    id: "fairing",
    label: "Fairings",
    does: "Bodywork that cuts through the air. The faster you go, the more it helps.",
    warning: "A side wind pushes on bodywork. A loose panel at speed can jam the bars or a wheel.",
    severity: "caution",
    levels: [
      { label: "None", includes: "Open bike" },
      { label: "Nose and screen", includes: "Air ducts, winglets and a clear screen. The front fender comes off", air: 0.09, lb: 3 },
      { label: "Nose, sides and belly", includes: "Adds vented side panels with gills and a belly pan", air: 0.19, lb: 7 },
      { label: "Full race kit", includes: "Adds a race tail", air: 0.28, lb: 10 },
    ],
  },
  discs: {
    id: "discs",
    label: "Wheel discs",
    does: "Smooth covers over the spokes. A small gain that only shows at speed.",
    warning: "A front disc catches side wind and pulls at the bars. A loose one can take spokes with it.",
    severity: "caution",
    levels: [
      { label: "None", includes: "Open spokes" },
      { label: "Rear disc", includes: "Safer in side wind", air: 0.02, lb: 1 },
      { label: "Both wheels", includes: "Front and rear", price: { min: 50, max: 110 }, air: 0.045, lb: 2 },
    ],
  },
  lighten: {
    id: "lighten",
    label: "Weight cut",
    does: "Take off what a race bike does not need. Quicker off the line and up hills.",
    warning: "Each part was doing a job. With no fenders, water and stones reach the motor and you.",
    severity: "caution",
    levels: [
      { label: "None", includes: "Everything on" },
      { label: "Light", includes: "Fork guards off, 10 lb less", lb: -10 },
      { label: "Medium", includes: "Side covers off too, 20 lb less", price: { min: 15, max: 35 }, lb: -20 },
      { label: "Extreme", includes: "Fenders off too, 30 lb less", price: { min: 30, max: 80 }, lb: -30 },
    ],
  },
  winding: {
    id: "winding",
    label: "Speed winding",
    does: "A motor rewound with fewer turns spins faster on the same battery. It pulls less from a stop.",
    warning: "Rewinding opens the motor and ends its warranty. More speed also means longer stops.",
    severity: "caution",
    levels: [
      { label: "None", includes: "Factory winding" },
      { label: "Fast", includes: "12% more motor speed", kv: 0.12 },
      { label: "Race", includes: "25% more motor speed", kv: 0.25 },
    ],
  },
  second: {
    id: "second",
    label: "Front motor",
    does: "A second motor in the front wheel with its own controller. Both wheels drive, for the biggest jump in horsepower.",
    warning: "It can spin or pull the front wheel mid corner, and it draws far more from the pack. The pack's own rating has to cover both motors.",
    severity: "danger",
    levels: [
      { label: "None", includes: "Rear drive" },
      { label: "Half size", includes: "Half the power of your main motor", motor: 0.5, lb: 9, gear: 400 },
      { label: "Matched", includes: "As strong as your main motor", motor: 1, lb: 16, gear: 800 },
    ],
  },
  cells: {
    id: "cells",
    label: "High-output cells",
    does: "Cells that hold their voltage when you pin it, so power does not fade.",
    warning: "Pack work is for a battery specialist. A mistake inside a pack can start a fire.",
    severity: "danger",
    levels: [
      { label: "None", includes: "Standard cells" },
      { label: "High output", includes: "Loses 40% less voltage under load", pack: 0.4 },
    ],
  },
  wiring: {
    id: "wiring",
    label: "Heavy wiring",
    does: "Thicker battery and motor leads waste less power as heat.",
    warning: "A bad crimp gets hotter than thin wire ever did. Fuse it for the wire you use.",
    severity: "caution",
    levels: [
      { label: "None", includes: "Stock leads" },
      { label: "Thick leads", includes: "Battery and motor leads", wire: 0.12, pack: 0.15 },
    ],
  },
  bearings: {
    id: "bearings",
    label: "Low-drag bearings",
    does: "Ceramic bearings in both wheels roll a little easier.",
    warning: "Ceramic chips if it is pressed in crooked, and it costs a lot for a small gain.",
    severity: "caution",
    levels: [
      { label: "None", includes: "Steel bearings" },
      { label: "Ceramic", includes: "Both wheels", price: { min: 40, max: 85 }, roll: 0.09 },
    ],
  },
};
export const MOD_LIST: Mod[] = Object.values(MODS);
export const NO_MODS: Mods = { fairing: 0, discs: 0, lighten: 0, winding: 0, second: 0, cells: 0, wiring: 0, bearings: 0 };
export const modLevel = (id: ModId, mods: Mods | undefined): ModLevel => MODS[id].levels[mods?.[id] ?? 0] ?? MODS[id].levels[0];
