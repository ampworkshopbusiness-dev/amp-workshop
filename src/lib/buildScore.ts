import { chassisOf } from "../data/chassis";
import { rideSpec, type RideSpec } from "../ride/rideModel";
import type { BuildChoices } from "./buildModel";

/**
 * Gear score: how good the bike is as it stands, from the same figures the ride uses. Top speed and
 * pull count most, then torque, brakes, tire grip, suspension, handling, range and weight. Looks never count.
 */
export function scoreOf(s: RideSpec): number {
  const dry = s.tread?.dry ?? { lean: 30, turn: 1, hold: 1 };
  return Math.max(
    50,
    Math.round(
      Math.max(0, s.topSpeedMph - 18) * 14.5 +
        s.accelMps2 * 80 +
        s.launchTorqueNm * 0.22 +
        ((s.brakePower ?? 1) - 1) * 500 +
        (dry.turn - 1) * 260 +
        (dry.hold - 1) * 260 +
        (dry.lean - 30) * 6 +
        ((s.suspension?.landing ?? 1) - 1) * 160 +
        Math.min(200, (s.rangeM / 1609.34) * 0.3) +
        (205 - s.weightLb) * 1.5,
    ),
  );
}

const known = new Map<string, number>();
/** The same from a list of parts. Worked out once for each build. */
export function buildScore(c: BuildChoices): number {
  const key = JSON.stringify([c.motorId, c.controllerId, c.wheelId, c.frontWheelId, c.sprocketId, c.batteryId, c.series, c.ampHours, c.treadId, c.suspId, c.rearShockId, c.valvingId, c.brakeId, c.weightLb, chassisOf(c.chassisId).id, c.tune, c.mods, c.frameId, c.cruiseMph]);
  let n = known.get(key);
  if (n === undefined) {
    if (known.size > 60) known.clear();
    known.set(key, (n = scoreOf(rideSpec(c))));
  }
  return n;
}
