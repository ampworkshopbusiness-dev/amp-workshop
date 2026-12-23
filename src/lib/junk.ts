import { COIN_SKINS } from "../config/coins";
import { COIN_PRIZES, TIERS, salvageValue, tierOfPrice, type Tier } from "../config/junkyard";
import { batteryPart, controllerPart, isMythic, motorPart, partPrice } from "../config/parts";
import { skins } from "../data/cosmetics";
import { batteryPacks, controllers, motorKits } from "../data/builds";
import { controllerName } from "./partLabels";

export type PrizeKind = "coins" | "motor" | "controller" | "battery" | "skin";
export interface Prize {
  /** The unlock id, or "coins-25". */
  id: string;
  kind: PrizeKind;
  name: string;
  tier: Tier;
  /** Coins it is worth: the prize itself, or what salvaging it pays. */
  coins: number;
  /** Chance in percent, exactly as rolled. */
  chance: number;
  /** The tier chances this was rolled at, when they are not the junkyard's. */
  odds?: Record<Tier, number>;
}

export const PRIZES: Prize[] = (() => {
  const found = new Map<string, Omit<Prize, "chance">>();
  const part = (id: string, kind: PrizeKind, name: string) => {
    const price = kind === "skin" ? COIN_SKINS[id] : partPrice(id);
    if (price && !isMythic(id) && !found.has(id)) found.set(id, { id, kind, name, tier: tierOfPrice(price), coins: salvageValue(price) });
  };
  for (const t of TIERS) for (const n of COIN_PRIZES[t.id]) found.set(`coins-${n}`, { id: `coins-${n}`, kind: "coins", name: `${n.toLocaleString("en-US")} coins`, tier: t.id, coins: n });
  for (const m of motorKits) part(motorPart(m), "motor", `${m.watts.toLocaleString("en-US")} W motor`);
  for (const c of controllers) part(controllerPart(c), "controller", `Controller: ${controllerName(c)}`);
  for (const b of batteryPacks) part(batteryPart(b.series), "battery", `${b.voltsLabel.replace(/\s*V$/, " V")} battery`);
  for (const s of skins) if (s.id) part(s.id, "skin", `${s.label} frame skin`);
  const all = [...found.values()];
  return all.map((p) => ({ ...p, chance: TIERS.find((t) => t.id === p.tier)!.chance / all.filter((q) => q.tier === p.tier).length }));
})();

/** The same prizes at another set of tier chances, such as a race finish. */
export function prizesAt(chances?: Record<Tier, number>): Prize[] {
  if (!chances) return PRIZES;
  return PRIZES.map((p) => ({ ...p, odds: chances, chance: chances[p.tier] / PRIZES.filter((q) => q.tier === p.tier).length }));
}

/** One roll at the published odds. */
export function rollPrize(random: () => number = Math.random, prizes: Prize[] = PRIZES): Prize {
  let at = random() * prizes.reduce((s, p) => s + p.chance, 0);
  for (const p of prizes) if ((at -= p.chance) < 0) return p;
  return prizes[0];
}
