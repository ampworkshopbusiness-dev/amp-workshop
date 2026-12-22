/**
 * Looks-only parts for the bike: headlight, lens, fork plate, seat cover and battery case.
 *
 * None of these change a number on the page. Brakes and suspension setup are the parts here
 * that ride differently, in the ride only. `member: true` marks a finish that needs a
 * membership; the first entry of every list is the free default. Shapes and prints are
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
];

export const lensColors: LensOption[] = [
  { id: "clear", label: "Clear", lens: 0xe6f3ff, beam: 0xfff1cf },
  { id: "yellow", label: "Yellow", member: true, lens: 0xffa90a, beam: 0xffbd30 },
  { id: "blue", label: "Blue", member: true, lens: 0x2f7dff, beam: 0x4d8dff },
  { id: "red", label: "Red", member: true, lens: 0xff2a22, beam: 0xff4034 },
  { id: "purple", label: "Purple", member: true, lens: 0x9a3cff, beam: 0xa65cff },
];

export const forkPlates: CosmeticOption[] = [
  { id: "race", label: "Race plate" },
  { id: "shield", label: "Lamp shield" },
  { id: "vented", label: "Vented plate" },
];

export const plateDesigns: CosmeticOption[] = [
  { id: "black", label: "Plain black" },
  { id: "number", label: "Race number", member: true },
  { id: "slash", label: "Volt slash", member: true },
  { id: "stripes", label: "Racing stripes", member: true },
  { id: "camo", label: "Night camo", member: true },
  { id: "carbon", label: "Carbon fiber", member: true },
];

export const seatCovers: CosmeticOption[] = [
  { id: "black", label: "Plain black" },
  { id: "ribbed", label: "Ribbed gripper, black", member: true },
  { id: "red", label: "Two-tone red", member: true },
  { id: "blue", label: "Two-tone blue", member: true },
  { id: "tan", label: "Saddle tan", member: true },
  { id: "camo", label: "Night camo", member: true },
  { id: "checker", label: "Checkerboard", member: true },
];

export const batteryCases: CosmeticOption[] = [
  { id: "black", label: "Black" },
  { id: "carbon", label: "Carbon fiber", member: true },
];

export interface BrakeOption extends CosmeticOption {
  pistons: 2 | 4;
  rotorMm: number;
  /** Ride-only stopping force against stock. A game setting, not a measured distance. */
  power: number;
  /** Caliper body color; left out, it stays black. */
  caliper?: number;
}

export const brakeSets: BrakeOption[] = [
  { id: "stock", label: "Stock: 2-piston, 203 mm rotors", pistons: 2, rotorMm: 203, power: 1 },
  { id: "four", label: "4-piston, 203 mm rotors", pistons: 4, rotorMm: 203, power: 1.2, caliper: 0xb3261e },
  { id: "big", label: "4-piston, 220 mm rotors", pistons: 4, rotorMm: 220, power: 1.3, caliper: 0xc9962b },
];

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

/** Frame skins, bought with coins. Prices are in `src/config/coins.ts`, by the same id. */
export const skins: CosmeticOption[] = [
  { id: "", label: "None: plain paint" },
  { id: "pinstripe", label: "Gold pinstripe" },
  { id: "tiger", label: "Tiger" },
  { id: "splatter", label: "Paint splatter" },
  { id: "circuit", label: "Live circuit" },
  { id: "sunset", label: "Neon sunset" },
  { id: "holo", label: "Hologram" },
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
}

export const COSMETIC_LISTS: Record<keyof Cosmetics, CosmeticOption[]> = {
  lightId: headlights,
  lensId: lensColors,
  plateId: forkPlates,
  plateDesignId: plateDesigns,
  seatId: seatCovers,
  caseId: batteryCases,
  brakeId: brakeSets,
  valvingId: valvings,
};
export const COSMETIC_KEYS = Object.keys(COSMETIC_LISTS) as (keyof Cosmetics)[];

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
