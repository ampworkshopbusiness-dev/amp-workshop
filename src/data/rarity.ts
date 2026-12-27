import { tierOfPrice, type Rank, type Tier } from "../config/junkyard";
import { COIN_SKINS } from "../config/coins";
import { isMythic, partPrice } from "../config/parts";

/**
 * How rare every choice in the garage is. Game flavor only: it says nothing about real stock.
 *
 * Motors, controllers, batteries and skins take their tier from their coin price, the same rule
 * the junkyard uses. Everything else is listed here; an id that is not listed is common.
 */
const LISTED: Record<string, Partial<Record<Tier, string>>> = {
  color: { uncommon: "racing ice forest", rare: "volt white orange", epic: "purple pink" },
  setup: { uncommon: "powder", epic: "blackout", legendary: "chrome carbon" },
  lightId: { rare: "baja", uncommon: "bar" },
  lensId: { uncommon: "yellow", rare: "blue red", epic: "purple" },
  plateId: { uncommon: "shield", rare: "vented" },
  plateDesignId: { uncommon: "number", rare: "slash stripes", epic: "camo", legendary: "carbon" },
  seatId: { uncommon: "ribbed", rare: "red redrib blue tan", epic: "white camo checker" },
  caseId: { legendary: "carbon" },
  chassisId: { legendary: "heavy light long short" },
  brakeId: { uncommon: "mtb180", rare: "four big moto2", epic: "six moto4", legendary: "moto6" },
  rearShockId: { uncommon: "air", rare: "piggyback", epic: "remote" },
  valvingId: { uncommon: "plush", epic: "race" },
  frameFinishId: { uncommon: "powder", epic: "blackout", legendary: "chrome carbon" },
  wheelFinishId: { uncommon: "powder", epic: "blackout", legendary: "chrome" },
  rimColorId: { uncommon: "white blue red green", rare: "bronze orange yellow teal", epic: "purple pink", legendary: "gold" },
  spokeColorId: { uncommon: "white blue red green", rare: "bronze orange yellow teal", epic: "purple pink", legendary: "gold" },
  sprocketColorId: { uncommon: "silver black white blue red green", rare: "bronze orange yellow teal", epic: "purple pink", legendary: "gold" },
  chainColorId: { uncommon: "silver black white blue red green", rare: "bronze orange yellow teal", epic: "purple pink", legendary: "gold" },
  barColorId: { uncommon: "silver black white blue red green", rare: "bronze orange yellow teal", epic: "purple pink", legendary: "gold" },
  gripColorId: { uncommon: "silver black white blue red green", rare: "bronze orange yellow teal", epic: "purple pink", legendary: "gold" },
  frontFenderColorId: { uncommon: "silver black white blue red green", rare: "bronze orange yellow teal", epic: "purple pink", legendary: "gold carbon" },
  rearFenderColorId: { uncommon: "silver black white blue red green", rare: "bronze orange yellow teal", epic: "purple pink", legendary: "gold carbon" },
  panelColorId: { uncommon: "silver black white blue red green", rare: "bronze orange yellow teal", epic: "purple pink", legendary: "gold carbon" },
  pegColorId: { uncommon: "silver black white blue red green", rare: "bronze orange yellow teal", epic: "purple pink", legendary: "gold" },
  tread: { uncommon: "dual", rare: "supermoto", epic: "slick" },
};
export function rarityOf(kind: string, id: string): Tier {
  const hit = Object.entries(LISTED[kind] ?? {}).find(([, ids]) => ids.split(" ").includes(id));
  return (hit?.[0] as Tier) ?? "common";
}
export const rarityOfPart = (part: string): Rank => {
  if (isMythic(part)) return "mythic";
  const price = partPrice(part) ?? 0;
  return price ? tierOfPrice(price) : "common";
};
export const rarityOfSkin = (id: string): Tier => (COIN_SKINS[id] ? tierOfPrice(COIN_SKINS[id]) : "common");

/** Parts with no coin price, ranked by what they cost for real. */
export function rarityByCost(list: { id: string; priceUsd?: number }[], id: string): Tier {
  const costs = [...new Set(list.map((o) => o.priceUsd ?? 0))].sort((a, b) => a - b);
  const at = costs.indexOf(list.find((o) => o.id === id)?.priceUsd ?? 0);
  const share = costs.length > 1 ? at / (costs.length - 1) : 0;
  return share >= 1 ? "legendary" : share > 0.7 ? "epic" : share > 0.45 ? "rare" : share > 0.2 ? "uncommon" : "common";
}
