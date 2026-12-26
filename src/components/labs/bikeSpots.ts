import type * as THREE from "three";
import type { EMotoPart } from "./EMoto3D";

/** One setting in the garage: the panel it is in, and the list inside that panel. */
export interface BikeSpot {
  bay: string;
  field: string;
}

/** Which setting changes each piece of the bike, by the piece's own name. First match wins. */
const SPOTS: [RegExp, string, string][] = [
  [/^ub_(seat|rib)/, "looks", "seatId"],
  [/^ub_(peg|crank|pedal)/, "looks", "pegColorId"],
  [/^ub_disc_cover/, "wheels", "wheelId"],
  [/^ub_plate/, "looks", "plateId"],
  [/^ub_(headlight|baja_|bar_(body|bezel|optic|led|lens))/, "looks", "lightId"],
  [/^ub_(lever|caliper|disc_|rotor_guard|brake_line|glow_)/, "brakes", "brakeId"],
  [/^ub_(grip|throttle)/, "looks", "gripColorId"],
  [/^ub_(bar|display)/, "looks", "barColorId"],
  [/^ub_front_fender/, "looks", "frontFenderColorId"],
  [/^ub_(mudguard|rear_fender|tail)/, "looks", "rearFenderColorId"],
  [/^ub_(fork_guard|fair_)/, "looks", "panelColorId"],
  [/^ub_chain$/, "looks", "chainColorId"],
  [/^ub_sprocket_r/, "wheels", "sprocketId"],
  [/^ub_(motor|front_motor|hub_motor|gearcase|sprocket_drive)/, "motor", "motorId"],
  [/^ub_battery/, "battery", "batteryId"],
  [/^ub_(controller|shunt_plate|cable)/, "controller", "controllerId"],
  [/^ub_shock/, "suspension", "rearShockId"],
  [/^ub_fork/, "suspension", "suspId"],
  [/^ub_tire/, "wheels", "treadId"],
  [/^ub_(rim|spokes|hub|axle)_/, "wheels", "wheelId"],
  [/^ub_(frame|subframe|brackets|swingarm|trim)/, "frame", "chassisId"],
];
/** For a piece with no name of its own. */
const BY_PART: Record<EMotoPart, [string, string]> = {
  motor: ["motor", "motorId"],
  controller: ["controller", "controllerId"],
  battery: ["battery", "batteryId"],
  wheels: ["wheels", "wheelId"],
  suspension: ["suspension", "suspId"],
  frame: ["frame", "chassisId"],
};

/** The setting for a piece of the bike, looking up through the groups it sits in. */
export function spotOf(piece: THREE.Object3D | null): BikeSpot | null {
  let part: EMotoPart | undefined;
  for (let o = piece; o; o = o.parent) {
    const hit = SPOTS.find(([name]) => name.test(o.name));
    if (hit) return { bay: hit[1], field: hit[2] };
    part ??= o.userData.part as EMotoPart | undefined;
  }
  return part ? { bay: BY_PART[part][0], field: BY_PART[part][1] } : null;
}
