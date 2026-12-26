/**
 * Achievements that are won once: some around the site, and one-off challenges in the ride game (`feat`). Numbers and ids only: names and
 * descriptions are in `src/data/copy.ts`. Each one counts different things done (`on`), so doing
 * the same thing twice never counts twice and progress can only grow.
 */
export type DeedLog = "pages" | "days" | "faults" | "labs" | "map" | "night" | "card" | "build" | "egg" | "skins" | "member" | "feat";
export interface Deed {
  id: string;
  on: DeedLog;
  goal: number;
  /** The one thing that counts, for logs that hold several. */
  mark?: string;
  /** Medal color, 1 (gray) to 7 (black). */
  tier: number;
}
export const DEEDS: Deed[] = [
  { id: "map", on: "map", goal: 1, tier: 1 },
  { id: "card", on: "card", goal: 2, tier: 1 },
  { id: "build", on: "build", goal: 1, tier: 1 },
  { id: "tour", on: "pages", goal: 8, tier: 2 },
  { id: "faults", on: "faults", goal: 5, tier: 2 },
  { id: "days3", on: "days", goal: 3, tier: 2 },
  { id: "labs", on: "labs", goal: 6, tier: 3 },
  { id: "night", on: "night", goal: 1, tier: 3 },
  { id: "days7", on: "days", goal: 7, tier: 3 },
  { id: "skins", on: "skins", goal: 5, tier: 4 },
  { id: "egg", on: "egg", goal: 1, tier: 4 },
  { id: "days30", on: "days", goal: 30, tier: 5 },
  { id: "member", on: "member", goal: 1, tier: 5 },
  { id: "days100", on: "days", goal: 100, tier: 6 },
  { id: "days365", on: "days", goal: 365, tier: 7 },
  { id: "cooked", on: "feat", mark: "cooked", goal: 1, tier: 1 },
  { id: "empty", on: "feat", mark: "empty", goal: 1, tier: 2 },
  { id: "stock", on: "feat", mark: "stock", goal: 1, tier: 3 },
  { id: "rain", on: "feat", mark: "rain", goal: 1, tier: 3 },
  { id: "redhot", on: "feat", mark: "redhot", goal: 1, tier: 3 },
  { id: "warm", on: "feat", mark: "warm", goal: 1, tier: 3 },
  { id: "eyes", on: "feat", mark: "eyes", goal: 1, tier: 4 },
  { id: "onewheel", on: "feat", mark: "onewheel", goal: 1, tier: 4 },
  { id: "photo", on: "feat", mark: "photo", goal: 1, tier: 4 },
  { id: "streak", on: "feat", mark: "streak", goal: 1, tier: 4 },
  { id: "comeback", on: "feat", mark: "comeback", goal: 1, tier: 5 },
  { id: "coast", on: "feat", mark: "coast", goal: 1, tier: 5 },
  { id: "clean", on: "feat", mark: "clean", goal: 1, tier: 5 },
  { id: "dark", on: "feat", mark: "dark", goal: 1, tier: 6 },
  { id: "blind", on: "feat", mark: "blind", goal: 1, tier: 7 },
];
export const isFeat = (d: Deed): boolean => d.on === "feat";
/** EXP for one. Membership gives none, so a level can't be bought. */
export const deedExp = (d: Deed): number => (d.on === "member" ? 0 : d.tier * 40);
