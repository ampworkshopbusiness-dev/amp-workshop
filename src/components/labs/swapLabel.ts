import { chassisOf } from "../../data/chassis";
import { brakeSets, headlights, forkPlates, rearShocks, seatCovers, skins, valvings } from "../../data/cosmetics";
import { bikeColors, sprocketChoices, stockSprocketId, suspensions, tireTreads } from "../../data/builds";
import type { BuildChoices } from "../../lib/buildModel";
import { controllerName, motorName, packName } from "../../lib/partLabels";
import { resolveBikeParts } from "./emotoBuild";
import type { SwapKind } from "./garage";

const label = (list: readonly { id: string; label: string }[], id: string | null | undefined) => list.find((x) => x.id === (id ?? ""))?.label ?? "";

/** The new part, by its numbers or finish, for the caption over the bike. */
export function swapLabel(kind: SwapKind, c: BuildChoices): string {
  const { plan } = resolveBikeParts(c);
  switch (kind) {
    case "motor":
      return motorName(plan.kit);
    case "controller":
      return controllerName(plan.ctrl);
    case "battery":
      return packName(plan.pack.volts, plan.pack.ampHours);
    case "sprocket":
      return label(sprocketChoices, c.sprocketId || stockSprocketId);
    case "tires":
      return `${plan.wheel.tireDiameterIn}" ${label(tireTreads, c.treadId)}`;
    case "light":
      return label(headlights, c.lightId);
    case "plate":
      return label(forkPlates, c.plateId);
    case "seat":
      return label(seatCovers, c.seatId);
    case "brakes":
      return label(brakeSets, c.brakeId);
    case "suspension":
      return label(suspensions, c.suspId) || label(valvings, c.valvingId);
    case "shock":
      return label(rearShocks, c.rearShockId);
    case "frame":
      return chassisOf(c.chassisId).label;
    default:
      return label(skins, c.skinId) || label(bikeColors, c.colorId);
  }
}
