/**
 * Looks-only parts for the bike: headlight, lens, fork plate, seat cover and battery case.
 *
 * None of these change a number on the page. `member: true` marks a finish that needs a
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
  { id: "yellow", label: "Yellow", member: true, lens: 0xffc21a, beam: 0xffc23a },
  { id: "blue", label: "Blue", member: true, lens: 0x2f7dff, beam: 0x4d8dff },
  { id: "red", label: "Red", member: true, lens: 0xff2a22, beam: 0xff4034 },
  { id: "purple", label: "Purple", member: true, lens: 0x9a3cff, beam: 0xa65cff },
];

export const forkPlates: CosmeticOption[] = [
  { id: "race", label: "MotoCutz-style race plate" },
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

/** The build fields these lists fill in. All optional, so older saves and links stay valid. */
export interface Cosmetics {
  lightId?: string;
  lensId?: string;
  plateId?: string;
  plateDesignId?: string;
  seatId?: string;
  caseId?: string;
}

export const COSMETIC_LISTS: Record<keyof Cosmetics, CosmeticOption[]> = {
  lightId: headlights,
  lensId: lensColors,
  plateId: forkPlates,
  plateDesignId: plateDesigns,
  seatId: seatCovers,
  caseId: batteryCases,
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

/** What the ride needs to light the road with this build's lamp. */
export function headlightBeam(from: Cosmetics | undefined): HeadlightOption["beam"] & { color: number } {
  const c = resolveCosmetics(from);
  const light = headlights.find((l) => l.id === c.lightId) ?? headlights[0];
  const lens = lensColors.find((l) => l.id === c.lensId) ?? lensColors[0];
  return { ...light.beam, color: lens.beam };
}
