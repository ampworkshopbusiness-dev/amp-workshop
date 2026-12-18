import { useMemo } from "react";
import { useBike } from "./customer";
import { BUILD_DEFAULTS, type BuildChoices } from "./buildModel";
import { batteryPacks, motorKits } from "../data/builds";
import { packOf } from "../data/packs";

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
  /** Short "motor · pack" line for the launch button. */
  summary: string;
}

type LabRecord = Record<string, string | number | boolean> | undefined;

const str = (raw: LabRecord, key: string, fallback: string): string =>
  raw && typeof raw[key] === "string" && raw[key] !== "" ? (raw[key] as string) : fallback;

const nullableStr = (raw: LabRecord, key: string, fallback: string | null): string | null => {
  const v = raw?.[key];
  if (v === "") return null;
  return typeof v === "string" ? v : fallback;
};

const num = (raw: LabRecord, key: string, fallback: number): number =>
  raw && typeof raw[key] === "number" && Number.isFinite(raw[key] as number) ? (raw[key] as number) : fallback;

export function buildFromLabs(labs: Record<string, Record<string, string | number | boolean>> | undefined): SavedBuild {
  const raw = labs?.build;
  const hasBuild = !!raw && Object.keys(raw).length > 0;

  const choices: BuildChoices = {
    motorId: str(raw, "motorId", BUILD_DEFAULTS.motorId),
    controllerId: str(raw, "controllerId", BUILD_DEFAULTS.controllerId),
    wheelId: str(raw, "wheelId", BUILD_DEFAULTS.wheelId),
    frontWheelId: nullableStr(raw, "frontWheelId", BUILD_DEFAULTS.frontWheelId),
    /* BuildLab fixes the frame to the dirt/e-moto frame; there is no frame picker. */
    frameId: "dirt",
    suspId: str(raw, "suspId", BUILD_DEFAULTS.suspId),
    sprocketId: nullableStr(raw, "sprocketId", BUILD_DEFAULTS.sprocketId),
    batteryId: nullableStr(raw, "batteryId", BUILD_DEFAULTS.batteryId),
    series: num(raw, "series", BUILD_DEFAULTS.series),
    ampHours: num(raw, "ampHours", BUILD_DEFAULTS.ampHours),
    cruiseMph: num(raw, "cruiseMph", BUILD_DEFAULTS.cruiseMph),
    weightLb: num(raw, "weightLb", BUILD_DEFAULTS.weightLb),
    budgetUsd: num(raw, "budgetUsd", BUILD_DEFAULTS.budgetUsd),
  };

  const kit = motorKits.find((m) => m.id === choices.motorId);
  const motorLabel = kit ? `${kit.brand} ${kit.model}` : choices.motorId;
  const named = batteryPacks.find((b) => b.id === choices.batteryId);
  const packLabel = named ? `${named.brand} ${named.model}` : `${packOf(choices.series).size.volts}V pack`;

  return {
    hasBuild,
    choices,
    motorLabel,
    packLabel,
    summary: `${motorLabel} · ${packLabel}`,
  };
}

export function useSavedBuild(): SavedBuild {
  const { labs } = useBike();
  return useMemo(() => buildFromLabs(labs), [labs]);
}
