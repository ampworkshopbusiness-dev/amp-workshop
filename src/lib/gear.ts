import type { Rank } from "../config/junkyard";
import { suspensions } from "../data/builds";
import { chassisOf } from "../data/chassis";
import { rarityByCost, rarityOf, rarityOfPart, rarityOfSkin } from "../data/rarity";
import { allControllers, allMotors, type BuildChoices } from "./buildModel";
import { batteryPart, controllerPart, motorPart } from "../config/parts";

/** Points a fitted part adds, by rarity. */
const POINTS: Record<Rank, number> = { common: 50, uncommon: 120, rare: 220, epic: 350, legendary: 500, mythic: 800 };
/** Parts anyone can fit for free count for less than the ones that are won. */
const FREE = 0.3;

/**
 * Gear score: what the bike being ridden is made of, as one number. Pass the build as it is ridden,
 * with parts that aren't unlocked already swapped out.
 */
export function gearScore(c: BuildChoices): number {
  const motor = allMotors.find((m) => m.id === c.motorId);
  const ctrl = allControllers.find((k) => k.id === c.controllerId);
  const won: Rank[] = [
    motor ? rarityOfPart(motorPart(motor)) : "common",
    ctrl ? rarityOfPart(controllerPart(ctrl)) : "common",
    rarityOfPart(batteryPart(c.series)),
    rarityOf("chassisId", chassisOf(c.chassisId).id),
  ];
  const free: Rank[] = [
    rarityOf("brakeId", c.brakeId ?? ""),
    rarityByCost(suspensions, c.suspId),
    rarityOf("rearShockId", c.rearShockId ?? ""),
    rarityOf("tread", c.treadId ?? ""),
    rarityOfSkin(c.skinId ?? ""),
  ];
  const sum = (list: Rank[]) => list.reduce((n, r) => n + POINTS[r], 0);
  return Math.round(sum(won) + sum(free) * FREE);
}
