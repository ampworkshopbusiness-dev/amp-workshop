/**
 * Looks-only parts for the bike: headlight, lens, fork plate, seat cover and battery case.
 *
 * None of these change a number on the page. Brakes and suspension setup are the parts here
 * that ride differently, in the ride only. The first entry of every list is the free default and
 * every other look needs a membership code. Shapes and prints are
 * original drawings: a brand is named in plain letters only, never as a copied logo.
 */
export interface CosmeticOption {
  id: string;
  label: string;
  member?: boolean;
}

export interface HeadlightOption extends CosmeticOption {
  /** How the lamp lights the road in the ride: brightness, reach in metres, cone half-angle. */
  beam: { power: number; reach: number; angle: number };
}

export interface LensOption extends CosmeticOption {
  /** Tint of the lens itself, and of the light it throws. */
  lens: number;
  beam: number;
}

export const headlights: HeadlightOption[] = [
  { id: "stock", label: "Stock round light", beam: { power: 1, reach: 46, angle: 0.42 } },
  { id: "baja", label: "Baja-style light", beam: { power: 1.7, reach: 78, angle: 0.36 } },
  { id: "bar", label: "Light bar", beam: { power: 1.5, reach: 54, angle: 0.74 } },
  { id: "none", label: "No headlight", beam: { power: 0, reach: 1, angle: 0.4 } },
];

export const lensColors: LensOption[] = [
  { id: "clear", label: "Clear", lens: 0xe6f3ff, beam: 0xfff1cf },
  { id: "yellow", label: "Yellow", lens: 0xffa90a, beam: 0xffbd30 },
  { id: "blue", label: "Blue", lens: 0x2f7dff, beam: 0x4d8dff },
  { id: "red", label: "Red", lens: 0xff2a22, beam: 0xff4034 },
  { id: "purple", label: "Purple", lens: 0x9a3cff, beam: 0xa65cff },
];

export const forkPlates: CosmeticOption[] = [
  { id: "race", label: "Race plate" },
  { id: "shield", label: "Lamp shield" },
  { id: "vented", label: "Vented plate" },
];

export const plateDesigns: CosmeticOption[] = [
  { id: "black", label: "Plain black" },
  { id: "number", label: "Race number" },
  { id: "slash", label: "Volt slash" },
  { id: "stripes", label: "Racing stripes" },
  { id: "camo", label: "Night camo" },
  { id: "carbon", label: "Carbon fiber" },
];

export const seatCovers: CosmeticOption[] = [
  { id: "black", label: "Plain black" },
  { id: "ribbed", label: "Gripper, black with gray ribs" },
  { id: "red", label: "Gripper, red with white ribs" },
  { id: "redrib", label: "Gripper, black with red ribs" },
  { id: "white", label: "Gripper, white with red ribs" },
  { id: "blue", label: "Gripper, blue with white ribs" },
  { id: "tan", label: "Gripper, tan with brown ribs" },
  { id: "camo", label: "Night camo with black ribs" },
  { id: "checker", label: "Checkerboard with black ribs" },
];

export const batteryCases: CosmeticOption[] = [
  { id: "black", label: "Black" },
  { id: "carbon", label: "Carbon fiber" },
];

export interface BrakeOption extends CosmeticOption {
  pistons: 2 | 4 | 6;
  rotorMm: number;
  /** Motorcycle calipers are deeper, with bigger pistons, than bicycle ones. */
  moto?: boolean;
  /** Ride-only stopping force against stock. A game setting, not a measured distance. */
  power: number;
  /** Caliper body color; left out, it stays black. */
  caliper?: number;
}

export const brakeSets: BrakeOption[] = [
  { id: "stock", label: "Stock: 2-piston, 203 mm rotors", pistons: 2, rotorMm: 203, power: 1 },
  { id: "mtb160", label: "MTB 2-piston, 160 mm rotors", pistons: 2, rotorMm: 160, power: 0.85, caliper: 0x2a2f37 },
  { id: "mtb180", label: "MTB 4-piston, 180 mm rotors", pistons: 4, rotorMm: 180, power: 1.1, caliper: 0x8f98a3 },
  { id: "four", label: "MTB 4-piston, 203 mm rotors", pistons: 4, rotorMm: 203, power: 1.2, caliper: 0xb3261e },
  { id: "big", label: "MTB 4-piston, 220 mm rotors", pistons: 4, rotorMm: 220, power: 1.3, caliper: 0xc9962b },
  { id: "six", label: "MTB 6-piston, 220 mm rotors", pistons: 6, rotorMm: 220, power: 1.4, caliper: 0x2563c9 },
  { id: "moto2", label: "Moto 2-piston, 240 mm rotors", pistons: 2, rotorMm: 240, moto: true, power: 1.35, caliper: 0x1d2127 },
  { id: "moto4", label: "Moto 4-piston, 260 mm rotors", pistons: 4, rotorMm: 260, moto: true, power: 1.5, caliper: 0xb9c0c9 },
  { id: "moto6", label: "Moto 6-piston, 270 mm rotors", pistons: 6, rotorMm: 270, moto: true, power: 1.6, caliper: 0xd6a02c },
];

/** Rear shock. A ride setting like the brakes: no measured figure and no price behind it. */
export interface RearShockOption extends CosmeticOption {
  /** Share of the frame's rear travel it lets through, and what it adds to landings and grip. */
  travel: number;
  landing: number;
  soak: number;
  hold: number;
  look: { kind: "coil" | "air"; spring?: number; trim?: number; reservoir?: "piggyback" | "remote" };
}
export const rearShocks: RearShockOption[] = [
  { id: "stock", label: "Stock coil shock", travel: 1, landing: 0, soak: 0, hold: 0, look: { kind: "coil" } },
  { id: "air", label: "Air shock: light and springy", travel: 0.9, landing: -0.02, soak: 0.04, hold: 0.03, look: { kind: "air", trim: 0xd6a02c } },
  { id: "piggyback", label: "Coil with piggyback reservoir", travel: 1.12, landing: 0.06, soak: 0.1, hold: 0.02, look: { kind: "coil", spring: 0xc4231c, trim: 0xc4231c, reservoir: "piggyback" } },
  { id: "remote", label: "Race coil with remote reservoir", travel: 1.2, landing: 0.1, soak: 0.14, hold: 0.05, look: { kind: "coil", spring: 0x2563c9, trim: 0x2563c9, reservoir: "remote" } },
];
export const rearShockOf = (id: string | undefined): RearShockOption => rearShocks.find((r) => r.id === id) ?? rearShocks[0];

/** Suspension setup. Like the brakes, these are ride settings with no measured figure behind them. */
export interface ValvingOption extends CosmeticOption {
  /** Added to the ride's landing limit, speed kept over a landing, and grip on dirt. */
  landing: number;
  soak: number;
  hold: number;
  spring: number;
  damping: number;
}

export const valvings: ValvingOption[] = [
  { id: "stock", label: "Stock setup", landing: 0, soak: 0, hold: 0, spring: 150, damping: 13 },
  { id: "plush", label: "Plush: soft and forgiving", landing: 0.12, soak: 0.22, hold: -0.02, spring: 95, damping: 11 },
  { id: "race", label: "Race: firm, holds a line", landing: 0.06, soak: 0.12, hold: 0.08, spring: 230, damping: 21 },
];
export const valvingOf = (id: string | undefined): ValvingOption => valvings.find((v) => v.id === id) ?? valvings[0];

/** How a painted part is finished. Chrome and matte black look the same whatever color is picked. */
export interface FinishOption extends CosmeticOption {
  metal: number;
  rough: number;
  /** Replaces the picked color. */
  color?: number;
  /** Mirror-like, so the material carries its own reflection. */
  shine?: number;
}
const FINISHES = {
  gloss: { id: "gloss", label: "Gloss paint", metal: 0.12, rough: 0.3 },
  powder: { id: "powder", label: "Powdercoat", metal: 0, rough: 0.82 },
  anodized: { id: "anodized", label: "Anodized", metal: 0.92, rough: 0.3, shine: 0.7 },
  chrome: { id: "chrome", label: "Chrome", metal: 1, rough: 0.04, color: 0xe3e8ee, shine: 1.05 },
  blackout: { id: "blackout", label: "Matte black", metal: 0.05, rough: 0.92, color: 0x0b0c0e },
  carbon: { id: "carbon", label: "Carbon fiber", metal: 0.35, rough: 0.24, color: 0x23272d },
} satisfies Record<string, FinishOption>;
export const frameFinishes: FinishOption[] = [FINISHES.gloss, FINISHES.powder, FINISHES.chrome, FINISHES.blackout, FINISHES.carbon];
export const wheelFinishes: FinishOption[] = [FINISHES.anodized, FINISHES.gloss, FINISHES.powder, FINISHES.chrome, FINISHES.blackout];

export interface WheelColor extends CosmeticOption {
  color: number;
}
const COLORS: Record<"black" | "silver", WheelColor> & { rest: WheelColor[] } = {
  black: { id: "black", label: "Black", color: 0x1c1f24 },
  silver: { id: "silver", label: "Silver", color: 0xcdd3da },
  rest: [
    { id: "white", label: "White", color: 0xf1f3f5 },
    { id: "gold", label: "Gold", color: 0xd6a02c },
    { id: "bronze", label: "Bronze", color: 0x8a5a2b },
    { id: "red", label: "Red", color: 0xc4231c },
    { id: "orange", label: "Orange", color: 0xf0691a },
    { id: "yellow", label: "Yellow", color: 0xf2cb1d },
    { id: "green", label: "Green", color: 0x1f9d4d },
    { id: "teal", label: "Teal", color: 0x12a5a0 },
    { id: "blue", label: "Blue", color: 0x1f5fe0 },
    { id: "purple", label: "Purple", color: 0x7a35d8 },
    { id: "pink", label: "Pink", color: 0xf0559b },
  ],
};
export const rimColors: WheelColor[] = [COLORS.black, COLORS.silver, ...COLORS.rest];
export const spokeColors: WheelColor[] = [COLORS.silver, COLORS.black, ...COLORS.rest];

/** Extra colors for one part each. The first of each list has no color, which leaves the part as it comes. */
export type PartColor = CosmeticOption & { color?: number };
const [WHITE, GOLD, ...OTHERS] = COLORS.rest;
export const driveColors: PartColor[] = [{ id: "stock", label: "Stock silver" }, COLORS.black, GOLD, ...OTHERS.filter((c) => c.id === "blue" || c.id === "red")];
/** Handlebars, grips and fenders come black. */
export const barColors: PartColor[] = [{ id: "stock", label: "Black" }, COLORS.silver, WHITE, GOLD, ...OTHERS];
export const panelColors: PartColor[] = [{ id: "stock", label: "Match the frame" }, COLORS.black, WHITE, GOLD, ...OTHERS];

/** Foot pegs and pedals come polished. */
export const pegColors: PartColor[] = [{ id: "stock", label: "Polished" }, COLORS.black, WHITE, GOLD, ...OTHERS];

/** Plastics also come in woven carbon. It goes last: share links store the position. */
const CARBON: PartColor = { id: "carbon", label: "Carbon fiber" };
export const fenderColors: PartColor[] = [...barColors, CARBON];

/** Frame skins, bought with coins. Prices are in `src/config/coins.ts`, by the same id. */
export const skins: CosmeticOption[] = [
  { id: "", label: "None: plain paint" },
  { id: "pinstripe", label: "Gold pinstripe" },
  { id: "tiger", label: "Tiger" },
  { id: "splatter", label: "Paint splatter" },
  { id: "carbon", label: "Carbon fiber" },
  { id: "circuit", label: "Live circuit" },
  { id: "sunset", label: "Neon sunset" },
  { id: "holo", label: "Hologram" },
  { id: "mist", label: "Morning mist" },
  { id: "ocean", label: "Deep ocean" },
  { id: "candy", label: "Candy fade" },
  { id: "toxic", label: "Toxic fade" },
  { id: "lava", label: "Lava fade" },
  { id: "aurora", label: "Aurora" },
  { id: "rosegold", label: "Rose gold fade" },
  { id: "galaxy", label: "Galaxy" },
  { id: "prism", label: "Prism" },
];

/** The build fields these lists fill in. All optional, so older saves and links stay valid. */
export interface Cosmetics {
  lightId?: string;
  lensId?: string;
  plateId?: string;
  plateDesignId?: string;
  seatId?: string;
  caseId?: string;
  brakeId?: string;
  valvingId?: string;
  frameFinishId?: string;
  wheelFinishId?: string;
  rimColorId?: string;
  spokeColorId?: string;
  rearShockId?: string;
  sprocketColorId?: string;
  chainColorId?: string;
  barColorId?: string;
  gripColorId?: string;
  frontFenderColorId?: string;
  rearFenderColorId?: string;
  panelColorId?: string;
  pegColorId?: string;
}

const LISTS: Record<keyof Cosmetics, CosmeticOption[]> = {
  lightId: headlights,
  lensId: lensColors,
  plateId: forkPlates,
  plateDesignId: plateDesigns,
  seatId: seatCovers,
  caseId: batteryCases,
  brakeId: brakeSets,
  valvingId: valvings,
  /* Share links store these by position, so new lists go at the end. */
  frameFinishId: frameFinishes,
  wheelFinishId: wheelFinishes,
  rimColorId: rimColors,
  spokeColorId: spokeColors,
  rearShockId: rearShocks,
  sprocketColorId: driveColors,
  chainColorId: driveColors,
  barColorId: barColors,
  gripColorId: barColors,
  frontFenderColorId: fenderColors,
  rearFenderColorId: fenderColors,
  panelColorId: [...panelColors, CARBON],
  pegColorId: pegColors,
};
/** These change how the ride feels, so they are parts and stay free. */
const RIDES_DIFFERENTLY: (keyof Cosmetics)[] = ["brakeId", "valvingId", "rearShockId"];
/** Every look past the stock one needs a code from a membership. */
export const COSMETIC_LISTS = Object.fromEntries(
  Object.entries(LISTS).map(([key, list]) => [
    key,
    RIDES_DIFFERENTLY.includes(key as keyof Cosmetics) ? list : list.map((o, i) => (i ? { ...o, member: true } : o)),
  ]),
) as Record<keyof Cosmetics, CosmeticOption[]>;
export const COSMETIC_KEYS = Object.keys(COSMETIC_LISTS) as (keyof Cosmetics)[];

/** One tap sets the whole bike. The rest of the build is left alone. */
export const looksSetups: { id: string; label: string; set: Cosmetics; member?: boolean }[] = [
  { id: "blackout", label: "Full matte black", member: true, set: { frameFinishId: "blackout", wheelFinishId: "blackout", rimColorId: "black", spokeColorId: "black", plateDesignId: "black", seatId: "black", caseId: "black" } },
  { id: "chrome", label: "Full chrome", member: true, set: { frameFinishId: "chrome", wheelFinishId: "chrome", rimColorId: "silver", spokeColorId: "silver" } },
  { id: "powder", label: "Powdercoat", member: true, set: { frameFinishId: "powder", wheelFinishId: "powder" } },
  {
    id: "carbon", label: "Full carbon fiber", member: true,
    set: {
      frameFinishId: "carbon", panelColorId: "carbon", frontFenderColorId: "carbon", rearFenderColorId: "carbon", plateDesignId: "carbon", caseId: "carbon", seatId: "black",
      wheelFinishId: "blackout", rimColorId: "black", spokeColorId: "black", sprocketColorId: "black", chainColorId: "black", pegColorId: "black",
    },
  },
  { id: "stock", label: "Stock", set: { frameFinishId: "gloss", wheelFinishId: "anodized", rimColorId: "black", spokeColorId: "silver" } },
];

/**
 * Every field filled with an id that exists. Pass `unlocked: false` to also swap each
 * members-only finish for the free default, which is what a non-member sees and rides.
 */
export function resolveCosmetics(from: Cosmetics | undefined, unlocked = true): Required<Cosmetics> {
  const out = {} as Required<Cosmetics>;
  for (const key of COSMETIC_KEYS) {
    const list = COSMETIC_LISTS[key];
    const hit = list.find((o) => o.id === from?.[key]);
    out[key] = hit && (unlocked || !hit.member) ? hit.id : list[0].id;
  }
  /* Only the Baja-style light has swappable lenses. */
  if (out.lightId !== "baja") out.lensId = lensColors[0].id;
  return out;
}

export const brakeOf = (id: string | undefined): BrakeOption => brakeSets.find((b) => b.id === id) ?? brakeSets[0];

/** What the ride needs to light the road with this build's lamp. */
export function headlightBeam(from: Cosmetics | undefined): HeadlightOption["beam"] & { color: number } {
  const c = resolveCosmetics(from);
  const light = headlights.find((l) => l.id === c.lightId) ?? headlights[0];
  const lens = lensColors.find((l) => l.id === c.lensId) ?? lensColors[0];
  return { ...light.beam, color: lens.beam };
}
