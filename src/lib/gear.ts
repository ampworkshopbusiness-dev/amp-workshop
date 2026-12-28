import { MYTHIC, batteryPart, controllerPart, motorPart, partPrice } from "../config/parts";
import type { Rank } from "../config/junkyard";
import { chassisItem, chassisList } from "../data/chassis";
import { packSizes } from "../data/packs";
import { rarityOf, rarityOfPart } from "../data/rarity";
import { allControllers, allMotors } from "./buildModel";
import { ownsFrame, ownsPart, type Wallet } from "./wallet";

/** Points for a part, by rarity. Mythic parts go up from there with what they are worth. */
const POINTS: Record<Rank, number> = { common: 50, uncommon: 130, rare: 220, epic: 330, legendary: 470, mythic: 550 };
const MYTHIC_MORE = 300;
/** What every part after the best one of its kind adds. */
const SPARE = 0.1;
const worths = Object.values(MYTHIC);
const [least, most] = [Math.min(...worths), Math.max(...worths)];

const pointsOf = (id: string): number => {
  const rank = rarityOfPart(id);
  return POINTS[rank] + (rank === "mythic" ? (MYTHIC_MORE * (MYTHIC[id] - least)) / (most - least) : 0);
};
/** The parts there are to collect, one list a kind. Starter parts are not on it: everyone has those. */
const collectible = (ids: string[], letter: string) =>
  [...new Set([...ids, ...Object.keys(MYTHIC).filter((id) => id.startsWith(letter))])].filter((id) => partPrice(id)).map((id) => ({ id, points: pointsOf(id), frame: false }));
const KINDS = [
  collectible(allMotors.map(motorPart), "m-"),
  collectible(allControllers.map(controllerPart), "c-"),
  collectible(packSizes.map((p) => batteryPart(p.series)), "b-"),
  chassisList.filter((c) => chassisItem(c.id)).map((c) => ({ id: chassisItem(c.id), points: POINTS[rarityOf("chassisId", c.id)], frame: true })),
];

/**
 * Hardware points: everything a rider has collected, whatever the bike wears right now. EXP and the Full
 * build badge run on it, since it only grows. The gear score people see is `buildScore`, the bike as it stands.
 * The best motor, controller, battery and frame count in full and every other one adds a tenth.
 * Skins, colors and other looks never count, and neither do parts that are free for everyone.
 */
export function gearScoreOf(owns: (id: string, frame: boolean) => boolean): number {
  return Math.round(
    KINDS.reduce((sum, kind) => {
      const have = kind.filter((p) => owns(p.id, p.frame)).map((p) => p.points);
      const best = Math.max(POINTS.common, ...have);
      return sum + best + SPARE * (have.reduce((n, p) => n + p, 0) - (have.length ? best : 0));
    }, 0),
  );
}
export const gearScore = (w: Wallet): number => gearScoreOf((id, frame) => (frame ? ownsFrame(w, id) : ownsPart(w, id)));
