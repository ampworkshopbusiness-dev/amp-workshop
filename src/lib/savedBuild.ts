import { useMemo } from "react";
import { useBike } from "./customer";
import { useEntitlement } from "../components/money/PremiumGate";
import { allControllers, allMotors, BUILD_DEFAULTS, type BuildChoices } from "./buildModel";
import {
  bikeColors,
  DEFAULT_BIKE_COLOR_ID,
  DEFAULT_TREAD_ID,
  frames,
  tireTreads,
} from "../data/builds";
import { packOf } from "../data/packs";
import { COSMETIC_KEYS, resolveCosmetics, skins } from "../data/cosmetics";
import { motorName, packName } from "./partLabels";
import { buildScore } from "./buildScore";
import { modsFromRecord, rideableMods, tuneFromRecord } from "./setup";
import { chassisItem, chassisOf } from "../data/chassis";
import { batteryPart, controllerPart, motorPart, ownsFrame, ownsPart, ownsSkin, useWallet, type Wallet } from "./wallet";

/**
 * The build a reader has already set up in Build a Bike.
 *
 * BuildLab writes its fields through `useLabField("build", ...)`, so the record in
 * `state.labs.build` is the same thing the lab itself restores on reload. Starting
 * the ride from another page (the Simulations overview) only needs to read that
 * record back out - no second copy of the build lives anywhere.
 */
export interface SavedBuild {
  /** True once at least one Build a Bike field has been stored on this device. */
  hasBuild: boolean;
  choices: BuildChoices;
  motorLabel: string;
  packLabel: string;
  frameLabel: string;
  treadLabel: string;
  /** Short "motor · pack" line for the launch button. */
  summary: string;
}

/** A named snapshot the reader saved from Build a Bike. */
export interface SavedBuildSlot {
  slot: string;
  savedAt: number;
  build: SavedBuild;
}

type LabRecord = Record<string, string | number | boolean> | undefined;

export const BUILD_SLOT_COUNT = 4;
const SLOT_KEYS = ["slot1", "slot2", "slot3", "slot4"] as const;

const str = (raw: LabRecord, key: string, fallback: string): string =>
  raw && typeof raw[key] === "string" && raw[key] !== "" ? (raw[key] as string) : fallback;

const nullableStr = (raw: LabRecord, key: string, fallback: string | null): string | null => {
  const v = raw?.[key];
  if (v === "") return null;
  return typeof v === "string" ? v : fallback;
};

const num = (raw: LabRecord, key: string, fallback: number): number =>
  raw && typeof raw[key] === "number" && Number.isFinite(raw[key] as number) ? (raw[key] as number) : fallback;

/**
 * Turns a stored build record into BuildChoices.
 *
 * Older saves can be missing fields (the frame picker was removed for a while, the tread
 * and colour pickers did not exist). Each missing or invalid field falls back on its own;
 * a valid stored frame is kept exactly as saved and is never overwritten by the default.
 */
export function choicesFromRecord(raw: LabRecord): BuildChoices {
  /* Only the Dirt / e-moto frame is offered now. An old save that used the retired
     Mini-bike or Fat tire frame keeps every compatible part and reads on the dirt frame;
     the stored record is never rewritten here. */
  const frameId = "dirt";
  const treadId = (() => {
    const v = raw?.treadId;
    if (typeof v === "string" && tireTreads.some((t) => t.id === v)) return v;
    return DEFAULT_TREAD_ID;
  })();
  const colorId = (() => {
    const v = raw?.colorId;
    if (typeof v === "string" && bikeColors.some((c) => c.id === v)) return v;
    return DEFAULT_BIKE_COLOR_ID;
  })();

  return {
    motorId: str(raw, "motorId", BUILD_DEFAULTS.motorId),
    controllerId: str(raw, "controllerId", BUILD_DEFAULTS.controllerId),
    wheelId: str(raw, "wheelId", BUILD_DEFAULTS.wheelId),
    frontWheelId: nullableStr(raw, "frontWheelId", BUILD_DEFAULTS.frontWheelId),
    frameId,
    suspId: str(raw, "suspId", BUILD_DEFAULTS.suspId),
    sprocketId: nullableStr(raw, "sprocketId", BUILD_DEFAULTS.sprocketId),
    batteryId: nullableStr(raw, "batteryId", BUILD_DEFAULTS.batteryId),
    treadId,
    colorId,
    series: num(raw, "series", BUILD_DEFAULTS.series),
    ampHours: num(raw, "ampHours", BUILD_DEFAULTS.ampHours),
    cruiseMph: num(raw, "cruiseMph", BUILD_DEFAULTS.cruiseMph),
    weightLb: num(raw, "weightLb", BUILD_DEFAULTS.weightLb),
    budgetUsd: num(raw, "budgetUsd", BUILD_DEFAULTS.budgetUsd),
    chassisId: chassisOf(raw?.chassisId).id,
    skinId: skins.some((s) => s.id === raw?.skinId) ? String(raw?.skinId) : "",
    ...resolveCosmetics(raw),
  };
}

/** The tune and mods on this device. They stay with the garage, whichever saved build is on the stand. */
export const setupFromLabs = (labs: Record<string, LabRecord> | undefined) => ({
  tune: tuneFromRecord(labs?.tuning, labs?.build?.valvingId),
  mods: modsFromRecord(labs?.mods),
});
export function useSetup(): Required<Pick<BuildChoices, "tune" | "mods">> {
  const { labs } = useBike();
  return useMemo(() => setupFromLabs(labs), [labs]);
}

export function savedBuildFromChoices(choices: BuildChoices, hasBuild: boolean): SavedBuild {
  const kit = allMotors.find((m) => m.id === choices.motorId);
  const motorLabel = kit ? motorName(kit) : choices.motorId;
  const packLabel = packName(packOf(choices.series).size.volts, choices.ampHours);
  const frame = frames.find((f) => f.id === choices.frameId) ?? frames[0];
  const tread = tireTreads.find((t) => t.id === choices.treadId) ?? tireTreads[0];
  return {
    hasBuild,
    choices,
    motorLabel,
    packLabel,
    frameLabel: frame.label,
    treadLabel: tread.label,
    summary: `${frame.label} · ${tread.label} · ${motorLabel} · ${packLabel}`,
  };
}

export function buildFromLabs(labs: Record<string, Record<string, string | number | boolean>> | undefined): SavedBuild {
  const raw = labs?.build;
  const hasBuild = !!raw && Object.keys(raw).length > 0;
  return savedBuildFromChoices({ ...choicesFromRecord(raw), ...setupFromLabs(labs) }, hasBuild);
}

/** What each locked part is swapped for in the ride. */
const STARTER_PARTS = { motorId: "qiwang-1000", controllerId: "votol-em100", series: 13, maxAmpHours: 20 };

/** The same build with every part the rider has not unlocked swapped for a starter part. */
export function rideableChoices(c: BuildChoices, wallet: Wallet): BuildChoices {
  const owns = (part: string) => ownsPart(wallet, part);
  const kit = allMotors.find((m) => m.id === c.motorId);
  const ctrl = allControllers.find((k) => k.id === c.controllerId);
  const out = { ...c };
  if (!ownsFrame(wallet, chassisItem(chassisOf(c.chassisId).id))) out.chassisId = "mid";
  if (kit && !owns(motorPart(kit))) out.motorId = STARTER_PARTS.motorId;
  if (ctrl && !owns(controllerPart(ctrl))) out.controllerId = STARTER_PARTS.controllerId;
  if (!owns(batteryPart(c.series))) {
    out.batteryId = null;
    out.series = STARTER_PARTS.series;
    out.ampHours = Math.min(c.ampHours, STARTER_PARTS.maxAmpHours);
  }
  out.mods = rideableMods(c.mods, c.mods?.second ? buildScore({ ...out, mods: { ...c.mods, second: 0 } }) : Infinity);
  const held = JSON.stringify(out.mods) === JSON.stringify({ ...rideableMods(c.mods, Infinity) });
  const same = held && out.motorId === c.motorId && out.controllerId === c.controllerId && out.series === c.series && out.chassisId === c.chassisId;
  return same ? c : out;
}

/* Frame colour and the printed finishes are member entitlements (see BuildLab). A device that
   once stored one shows and launches the default finish while it is not a member. */
function lockFrame(full: SavedBuild, unlocked: boolean, wallet: Wallet): SavedBuild {
  const parts = rideableChoices(full.choices, wallet);
  const build = parts === full.choices ? full : savedBuildFromChoices(parts, full.hasBuild);
  const skin = build.choices.skinId ?? "";
  const saved = ownsSkin(wallet, skin) ? build : savedBuildFromChoices({ ...build.choices, skinId: "" }, build.hasBuild);
  if (unlocked) return saved;
  const free = { colorId: DEFAULT_BIKE_COLOR_ID, ...resolveCosmetics(saved.choices, false) };
  if (saved.choices.colorId === free.colorId && COSMETIC_KEYS.every((k) => saved.choices[k] === free[k])) return saved;
  return savedBuildFromChoices({ ...saved.choices, ...free }, saved.hasBuild);
}

export function useSavedBuild(): SavedBuild {
  const { labs } = useBike();
  const { unlocked } = useEntitlement();
  const wallet = useWallet();
  return useMemo(() => lockFrame(buildFromLabs(labs), unlocked, wallet), [labs, unlocked, wallet]);
}

/** The build as planned: locked parts stay on, because only the ride swaps them out. */
export function usePlannedBuild(): BuildChoices {
  const { labs } = useBike();
  const looks = useSavedBuild().choices;
  return useMemo(() => {
    const { mods } = setupFromLabs(labs);
    const { motorId, controllerId, batteryId, series, ampHours, chassisId } = choicesFromRecord(labs.build);
    return { ...looks, motorId, controllerId, batteryId, series, ampHours, chassisId, mods };
  }, [labs, looks]);
}

/* ------------------------------------------------------------------ saved slots */

/** Reads the named build snapshots stored on this device, in slot order. */
export function slotsFromLabs(
  labs: Record<string, Record<string, string | number | boolean>> | undefined,
): SavedBuildSlot[] {
  const store = labs?.buildSaved;
  const out: SavedBuildSlot[] = [];
  for (const slot of SLOT_KEYS) {
    const raw = store?.[slot];
    if (typeof raw !== "string" || !raw) continue;
    try {
      const parsed = JSON.parse(raw) as { at?: number; choices?: Record<string, string | number | boolean> };
      if (!parsed || typeof parsed !== "object" || !parsed.choices) continue;
      out.push({
        slot,
        savedAt: typeof parsed.at === "number" ? parsed.at : 0,
        build: savedBuildFromChoices({ ...choicesFromRecord(parsed.choices), ...setupFromLabs(labs) }, true),
      });
    } catch {
      /* A torn or hand-edited slot is ignored, never allowed to break the list. */
    }
  }
  return out;
}

export function useSavedBuildSlots(): SavedBuildSlot[] {
  const { labs } = useBike();
  const { unlocked } = useEntitlement();
  const wallet = useWallet();
  return useMemo(
    () => slotsFromLabs(labs).map((slot) => ({ ...slot, build: lockFrame(slot.build, unlocked, wallet) })),
    [labs, unlocked, wallet],
  );
}

export function slotKey(index: number): string {
  return SLOT_KEYS[Math.max(0, Math.min(SLOT_KEYS.length - 1, index))];
}

export const slotLabel = (slot: string): string => `Build ${slot.replace("slot", "")}`;
