/**
 * Achievements earned around the site, outside the ride game. Numbers and ids only: names and
 * descriptions are in `src/data/copy.ts`. Each one counts different things done (`on`), so doing
 * the same thing twice never counts twice and progress can only grow.
 */
export type DeedLog = "pages" | "days" | "faults" | "labs" | "map" | "night" | "card" | "build" | "egg" | "skins" | "member";
export interface Deed {
  id: string;
  on: DeedLog;
  goal: number;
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
];
/** EXP for one. Membership gives none, so a level can't be bought. */
export const deedExp = (d: Deed): number => (d.on === "member" ? 0 : d.tier * 40);
