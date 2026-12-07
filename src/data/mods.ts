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

export interface ModLevel {
  id: string;
  label: string;
  /** The numeric value this level represents for the model. */
  value: number;
  /** What's physically included at this level. */
  includes: string;
  /** Estimated cost range for this level in USD (used/aftermarket). */
  costRange?: { min: number; max: number };
}

export interface Mod {
  id: ModId;
  label: string;
  does: string;
  /** The discrete levels available for this mod. First is always "off" (value 0). */
  levels: ModLevel[];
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
    levels: [
      { id: "off", label: "Off", value: 0, includes: "Stock controller limit", costRange: { min: 0, max: 0 } },
      { id: "mild", label: "Mild", value: 25, includes: "Single shunt resistor, ~25% more current", costRange: { min: 5, max: 15 } },
      { id: "medium", label: "Medium", value: 50, includes: "Dual shunt resistors, ~50% more current", costRange: { min: 10, max: 25 } },
      { id: "aggressive", label: "Aggressive", value: 100, includes: "Full bypass, double the stock current", costRange: { min: 15, max: 40 } },
    ],
    warning: "The controller's MOSFETs and the pack's BMS both have hard limits. Past them, the box cooks itself, the pack trips, or the connector melts. This mod voids every warranty and most places call it tampering.",
    severity: "danger",
  },
  weight: {
    id: "weight",
    label: "Weight reduction",
    does: "Strip non-essentials: racks, fenders, kickstand, heavy seat. Swap to lighter components where the budget allows.",
    levels: [
      { id: "off", label: "Stock", value: 0, includes: "All original equipment", costRange: { min: 0, max: 0 } },
      { id: "light", label: "Light", value: 10, includes: "Kickstand, rack removed (-10 lb)", costRange: { min: 0, max: 0 } },
      { id: "medium", label: "Medium", value: 20, includes: "Fenders, heavy seat swapped (-20 lb)", costRange: { min: 15, max: 35 } },
      { id: "extreme", label: "Extreme", value: 30, includes: "Everything non-essential gone (-30 lb)", costRange: { min: 30, max: 80 } },
    ],
    warning: "Every pound you remove is a pound that was doing a job. The kickstand keeps the bike upright, the fender keeps water out of the motor, the rack keeps your hands free. Strip too much and the bike becomes harder to live with, not faster.",
    severity: "caution",
  },
  cooling: {
    id: "cooling",
    label: "Motor/controller cooling",
    does: "Add heat sinks to the motor casing and the controller box. More surface area means more heat leaves the box per degree of temperature difference.",
    levels: [
      { id: "off", label: "Stock", value: 0, includes: "Bare motor and controller casings", costRange: { min: 0, max: 0 } },
      { id: "fins", label: "Cooling fins", value: 30, includes: "Aluminum fins on motor and controller", costRange: { min: 10, max: 25 } },
      { id: "fins-fan", label: "Fins + fan", value: 55, includes: "Fins with active airflow from a small fan", costRange: { min: 20, max: 45 } },
      { id: "active", label: "Active cooling", value: 80, includes: "Water-cooled cold plate or forced-air duct", costRange: { min: 50, max: 120 } },
    ],
    warning: "Exposed fins are sharp, collect grit, and change the bike's silhouette. A fin that snaps off at speed becomes a projectile. The motor's own casing is already a heat sink; adding more only helps if the bottleneck is surface area, not internal conduction.",
    severity: "caution",
  },
  aero: {
    id: "aero",
    label: "Aerodynamic mods",
    does: "Fairing, wheel covers, tucked riding position. Drag grows with the square of speed, so at 30 mph aero is the cheapest mph on the table.",
    levels: [
      { id: "off", label: "Stock", value: 0, includes: "Upright rider, bare frame", costRange: { min: 0, max: 0 } },
      { id: "fairing", label: "Fairing", value: 15, includes: "Front fairing or windshield", costRange: { min: 25, max: 60 } },
      { id: "fairing-covers", label: "Fairing + covers", value: 28, includes: "Fairing with wheel covers", costRange: { min: 50, max: 110 } },
      { id: "full", label: "Full aero kit", value: 40, includes: "Full fairing, wheel covers, tucked position", costRange: { min: 80, max: 180 } },
    ],
    warning: "Fairings add weight, catch crosswinds, and fail catastrophically when a bolt works loose at speed. A wheel cover that peels off at 25 mph will take your spokes with it. Every aero gain here assumes the mod stays attached.",
    severity: "caution",
  },
  field: {
    id: "field",
    label: "Field weakening",
    does: "Reprogram the controller to push current into the windings even after the back-EMF matches the pack voltage. The motor spins faster than its voltage would normally allow, at the cost of torque and efficiency.",
    levels: [
      { id: "off", label: "Off", value: 0, includes: "Stock controller mapping", costRange: { min: 0, max: 0 } },
      { id: "mild", label: "Mild", value: 10, includes: "~10% field weakening, slight top speed gain", costRange: { min: 0, max: 0 } },
      { id: "medium", label: "Medium", value: 20, includes: "~20% field weakening, noticeable heat", costRange: { min: 0, max: 0 } },
      { id: "aggressive", label: "Aggressive", value: 30, includes: "~30% field weakening, mostly heat", costRange: { min: 0, max: 0 } },
    ],
    warning: "Field weakening is where the motor stops being a motor and starts being a generator in reverse. Efficiency drops, heat rises, and the range figure the build lab printed becomes optimistic. Past 20% most motors are making more heat than torque.",
    severity: "danger",
  },
  battery: {
    id: "battery",
    label: "Battery cooling",
    does: "Active or passive cooling for the pack: a fan, a heat sink, or just better ventilation. A cool pack sustains its voltage under load; a hot one sags and trips its BMS.",
    levels: [
      { id: "off", label: "Stock", value: 0, includes: "Sealed battery case", costRange: { min: 0, max: 0 } },
      { id: "vents", label: "Passive vents", value: 8, includes: "Ventilation slots in battery case", costRange: { min: 0, max: 10 } },
      { id: "fan", label: "Fan cooling", value: 18, includes: "Small fan blowing across the pack", costRange: { min: 10, max: 25 } },
      { id: "active", label: "Active cooling", value: 25, includes: "Dedicated fan duct or thermal management", costRange: { min: 25, max: 55 } },
    ],
    warning: "Lithium cells do not like being cold either. Below 50°F the pack's internal resistance rises and the BMS may refuse to discharge. Cooling is only useful if the pack is actually getting hot, which most commuter packs do not on a 10-mile ride.",
    severity: "caution",
  },
  drivetrain: {
    id: "drivetrain",
    label: "Drivetrain efficiency",
    does: "Ceramic bearings, fresh lubrication, belt instead of chain. Every watt the drivetrain wastes is a watt the motor has to replace.",
    levels: [
      { id: "stock", label: "Stock", value: 0, includes: "Standard chain, basic lube", costRange: { min: 0, max: 0 } },
      { id: "lube", label: "Better lube", value: 4, includes: "Premium synthetic lubricant", costRange: { min: 5, max: 12 } },
      { id: "ceramic", label: "Ceramic bearings", value: 9, includes: "Ceramic bearing upgrade in hubs and BB", costRange: { min: 40, max: 85 } },
      { id: "belt", label: "Belt drive", value: 15, includes: "Belt drive replacing chain", costRange: { min: 70, max: 140 } },
    ],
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
