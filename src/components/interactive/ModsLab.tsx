import { useMemo, useState, type CSSProperties } from "react";
import { copy } from "../../data/copy";
import { MOD_LIST, MODS_STOCK, type ModId } from "../../data/mods";
import { useLabField } from "../../lib/customer";
import { usePlannedBuild } from "../../lib/savedBuild";
import { planMods, type ModsConfig } from "../../lib/modsModel";
import type { SwapKind } from "../labs/garage";
import { Bays, PartCards, Vitals, type Bay, type BayIcon } from "../garage/Bays";
import { LabAbout } from "../garage/LabAbout";
import { useJob, useStage } from "../garage/stage";
import { ThrottleSticker } from "./ThrottleSticker";

const p = copy.labs.mods;

const WARN = "var(--warn)";
const DANGER = "var(--danger)";

const g = copy.labs.garage;
/** Where each mod is fitted, so the bike can act it out. */
const MOD_AT: Record<ModId, SwapKind> = {
  shunt: "controller",
  weight: "paint",
  cooling: "motor",
  aero: "tires",
  field: "motor",
  battery: "battery",
  drivetrain: "sprocket",
};
const MOD_ICON: Record<ModId, BayIcon> = {
  shunt: "controller",
  weight: "weight",
  cooling: "cooling",
  aero: "aero",
  field: "motor",
  battery: "battery",
  drivetrain: "wheels",
};

/** The visible level name for a mod's current numeric value, e.g. 50 -> "Medium". */
function levelName(mod: ModId, value: number): string | null {
  const item = MOD_LIST.find((m) => m.id === mod);
  if (!item) return null;
  const level = item.levels.find((l) => l.value === value);
  return level ? level.label : null;
}

export function ModsLab() {
  const [bay, setBay] = useState<string>(MOD_LIST[0].id);
  const [job, act] = useJob();
  /* The side sticker writes this field; the 3D preview below reads it for wheel spin and wind. */
  const [throttle] = useLabField("mods", "throttle", 0);
  const [shunt, setShunt] = useLabField("mods", "shunt", MODS_STOCK.shunt);
  const [weight, setWeight] = useLabField("mods", "weight", MODS_STOCK.weight);
  const [cooling, setCooling] = useLabField("mods", "cooling", MODS_STOCK.cooling);
  const [aero, setAero] = useLabField("mods", "aero", MODS_STOCK.aero);
  const [field, setField] = useLabField("mods", "field", MODS_STOCK.field);
  const [battery, setBattery] = useLabField("mods", "battery", MODS_STOCK.battery);
  const [drivetrain, setDrivetrain] = useLabField("mods", "drivetrain", MODS_STOCK.drivetrain);

  /* The mods sit on the build from the Build tab, and never change it. */
  const build = usePlannedBuild();

  const setters: Record<ModId, (v: number) => void> = {
    shunt: setShunt,
    weight: setWeight,
    cooling: setCooling,
    aero: setAero,
    field: setField,
    battery: setBattery,
    drivetrain: setDrivetrain,
  };

  const cfg = useMemo<ModsConfig>(
    () => ({
      base: { ...build },
      shunt,
      weight,
      cooling,
      aero,
      field,
      battery,
      drivetrain,
    }),
    [build, shunt, weight, cooling, aero, field, battery, drivetrain],
  );

  const result = planMods(cfg);
  const activeMods = MOD_LIST.filter((m) => {
    const val = cfg[m.id as keyof typeof cfg];
    return typeof val === "number" && val > 0;
  });

  // Calculate total cost range of active mods
  const totalCostRange = activeMods.reduce(
    (acc, mod) => {
      const val = cfg[mod.id as keyof typeof cfg] as number;
      const level = mod.levels.find((l) => l.value === val);
      return {
        min: acc.min + (level?.costRange?.min ?? 0),
        max: acc.max + (level?.costRange?.max ?? 0),
      };
    },
    { min: 0, max: 0 },
  );

  const reset = () => {
    setShunt(0);
    setWeight(0);
    setCooling(0);
    setAero(0);
    setField(0);
    setBattery(0);
    setDrivetrain(0);
  };

  useStage({
    spin: Number(throttle) || 0,
    label: p.sceneLabel,
    choices: build,
    mods: { shunt, weight, cooling, aero },
    job,
  });
  const usd = (r?: { min: number; max: number }) => (r && r.max > 0 ? `$${r.min}–${r.max}` : undefined);

  const bays: Bay[] = MOD_LIST.map((mod) => {
    const val = cfg[mod.id as keyof typeof cfg] as number;
    const level = mod.levels.find((l) => l.value === val) ?? mod.levels[0];
    return {
      id: mod.id,
      icon: MOD_ICON[mod.id],
      label: mod.id === "battery" ? g.bays.modBattery : g.bays[mod.id],
      badge: val > 0 ? 1 : 0,
      value: levelName(mod.id, val) ?? g.stock,
      body: (
        <>
          <p>{mod.does}</p>
          <PartCards
            label={g.modLevel}
            value={String(level.value)}
            items={mod.levels.map((l) => ({ id: String(l.value), label: l.label, sub: l.includes, price: usd(l.costRange) }))}
            onPick={(id) => {
              const next = mod.levels.find((l) => String(l.value) === id);
              setters[mod.id](Number(id));
              act(MOD_AT[mod.id], true, mod.label, next?.label ?? "");
            }}
          />
          <div
            className="lab-reading"
            style={{ "--lab-status": mod.severity === "danger" ? DANGER : WARN, "--lab-ink": mod.severity === "danger" ? "var(--danger-soft)" : "var(--warn-soft)" } as CSSProperties}
          >
            <span>
              <b>{mod.severity === "danger" ? p.dangerPrefix : p.cautionPrefix}</b> {mod.warning}
            </span>
          </div>
        </>
      ),
    };
  });
  bays.push(
    {
      id: "safety",
      icon: "safety",
      label: g.bays.safety,
      badge: activeMods.length,
      body: (
        <>
          <p>{activeMods.length ? p.safetyBody : g.safetyEmpty}</p>
          {activeMods.map((mod) => (
            <p key={mod.id} className="lab-reading" style={{ "--lab-status": DANGER, "--lab-ink": "var(--danger-soft)" } as CSSProperties}>
              <span>
                <b>{mod.label}:</b> {mod.warning}
              </span>
            </p>
          ))}
          <button type="button" className="btn btn-ghost" onClick={reset}>
            {p.reset}
          </button>
          <p className="t-meta">{p.buildNote}</p>
        </>
      ),
    },
    { id: "about", icon: "about", label: g.bays.about, body: <LabAbout id="mods" /> },
  );

  return (
    <>
      <Bays bays={bays} open={bay} onOpen={setBay} label={g.railMods} />
      <Vitals
        items={[
          { label: g.top, value: result.topMph, unit: "mph", digits: 1, full: 90 },
          { label: g.sustained, value: result.sustainedW, unit: "W", full: 12000 },
          { label: g.range, value: result.rangeMiles, unit: "mi", full: 120 },
          { label: g.price, value: totalCostRange.max, unit: "", full: 3000, text: totalCostRange.max ? `$${totalCostRange.min}–${totalCostRange.max}` : "$0" },
        ]}
        alert={activeMods.find((m) => m.severity === "danger")?.label}
        onAlert={() => setBay("safety")}
      />
      <div className="gar-side">
        <ThrottleSticker lab="mods" topMph={result.topMph} compact />
      </div>
    </>
  );
}
