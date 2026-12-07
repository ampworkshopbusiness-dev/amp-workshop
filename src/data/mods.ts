/**
 * The mods lab's vocabulary: what the visitor can tweak without replacing a part,
 * and the safety warnings each one carries.
 *
 * Every mod is a hypothetical. The numbers are teaching models, not promises: a
 * shunt mod that doubles the controller's current limit also doubles its heat,
 * and the thermal model below is what says when that becomes a fire rather than
 * a faster bike.
 */

export type ModId =
  | "shunt"
  | "weight"
  | "cooling"
  | "aero"
  | "field"
  | "battery"
  | "drivetrain";

export interface Mod {
  id: ModId;
  label: string;
  does: string;
  /** The unit the slider uses. */
  unit: string;
  /** Slider range. */
  min: number;
  max: number;
  step: number;
  /** What the mod costs in safety, reliability or legality. */
  warning: string;
  /** The severity of the warning: "caution" | "danger". */
  severity: "caution" | "danger";
}

export const MODS: Record<ModId, Mod> = {
  shunt: {
    id: "shunt",
    label: "Shunt modding",
    does: "Bypass the controller's current limit by adding a parallel resistor. The box thinks it is seeing less current than it actually is, so it lets more through.",
    unit: "%",
    min: 0,
    max: 100,
    step: 5,
    warning: "The controller's MOSFETs and the pack's BMS both have hard limits. Past them, the box cooks itself, the pack trips, or the connector melts. This mod voids every warranty and most places call it tampering.",
    severity: "danger",
  },
  weight: {
    id: "weight",
    label: "Weight reduction",
    does: "Strip non-essentials: racks, fenders, kickstand, heavy seat. Swap to lighter components where the budget allows.",
    unit: "lb",
    min: 0,
    max: 30,
    step: 1,
    warning: "Every pound you remove is a pound that was doing a job. The kickstand keeps the bike upright, the fender keeps water out of the motor, the rack keeps your hands free. Strip too much and the bike becomes harder to live with, not faster.",
    severity: "caution",
  },
  cooling: {
    id: "cooling",
    label: "Cooling fins",
    does: "Add heat sinks to the motor casing and the controller box. More surface area means more heat leaves the box per degree of temperature difference.",
    unit: "%",
    min: 0,
    max: 80,
    step: 5,
    warning: "Exposed fins are sharp, collect grit, and change the bike's silhouette. A fin that snaps off at speed becomes a projectile. The motor's own casing is already a heat sink; adding more only helps if the bottleneck is surface area, not internal conduction.",
    severity: "caution",
  },
  aero: {
    id: "aero",
    label: "Aerodynamic mods",
    does: "Fairing, wheel covers, tucked riding position. Drag grows with the square of speed, so at 30 mph aero is the cheapest mph on the table.",
    unit: "%",
    min: 0,
    max: 40,
    step: 2,
    warning: "Fairings add weight, catch crosswinds, and fail catastrophically when a bolt works loose at speed. A wheel cover that peels off at 25 mph will take your spokes with it. Every aero gain here assumes the mod stays attached.",
    severity: "caution",
  },
  field: {
    id: "field",
    label: "Field weakening",
    does: "Reprogram the controller to push current into the windings even after the back-EMF matches the pack voltage. The motor spins faster than its voltage would normally allow, at the cost of torque and efficiency.",
    unit: "%",
    min: 0,
    max: 30,
    step: 2,
    warning: "Field weakening is where the motor stops being a motor and starts being a generator in reverse. Efficiency drops, heat rises, and the range figure the build lab printed becomes optimistic. Past 20% most motors are making more heat than torque.",
    severity: "danger",
  },
  battery: {
    id: "battery",
    label: "Battery cooling",
    does: "Active or passive cooling for the pack: a fan, a heat sink, or just better ventilation. A cool pack sustains its voltage under load; a hot one sags and trips its BMS.",
    unit: "°F",
    min: 0,
    max: 25,
    step: 1,
    warning: "Lithium cells do not like being cold either. Below 50°F the pack's internal resistance rises and the BMS may refuse to discharge. Cooling is only useful if the pack is actually getting hot, which most commuter packs do not on a 10-mile ride.",
    severity: "caution",
  },
  drivetrain: {
    id: "drivetrain",
    label: "Drivetrain efficiency",
    does: "Ceramic bearings, fresh lubrication, belt instead of chain. Every watt the drivetrain wastes is a watt the motor has to replace.",
    unit: "%",
    min: 0,
    max: 15,
    step: 1,
    warning: "Ceramic bearings are brittle and expensive. A contaminated belt slips and wears faster than a chain. The gains here are real but small: a well-maintained chain is already 95% efficient, so the most you can buy is 5%.",
    severity: "caution",
  },
};

export const MOD_LIST: Mod[] = Object.values(MODS);

/** The bike the mods lab opens with: a mid-kit commuter on a 48V pack. */
export const MODS_STOCK = {
  motorId: "bafang-bbs02",
  controllerId: "bbs02-stock",
  wheelId: "w26",
  frameId: "fat-tire",
  suspId: "f80",
  effortId: "throttle",
  series: 13,
  ampHours: 12.8,
  cruiseMph: 20,
  weightLb: 205,
  pressurePsi: 30,
  postureId: "upright",
  ratioMult: 1,
  textureId: "slick",
  shunt: 0,
  weight: 0,
  cooling: 0,
  aero: 0,
  field: 0,
  battery: 0,
  drivetrain: 0,
};
