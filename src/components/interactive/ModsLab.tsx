import { useMemo, useState, type CSSProperties } from "react";
import { copy } from "../../data/copy";
import { MOD_LIST, NO_MODS, modLevel, type ModId } from "../../data/mods";
import { planBuild } from "../../lib/buildModel";
import { useLabField, useLabFields } from "../../lib/customer";
import { buildScore } from "../../lib/buildScore";
import { usePlannedBuild, useSavedBuild } from "../../lib/savedBuild";
import { modCount } from "../../lib/setup";
import { Bays, PartCards, Vitals, type Bay, type BayIcon } from "../garage/Bays";
import { Gains } from "../garage/Gains";
import { LabAbout } from "../garage/LabAbout";
import { useStage } from "../garage/stage";
import { ThrottleSticker } from "./ThrottleSticker";
import { speedRows } from "./TuningLab";

const p = copy.labs.mods;
const g = copy.labs.garage;

const MOD_ICON: Record<ModId, BayIcon> = {
  fairing: "aero",
  discs: "wheels",
  lighten: "weight",
  winding: "motor",
  second: "drive",
  cells: "battery",
  wiring: "moves",
  bearings: "goal",
};
const usd = (r?: { min: number; max: number }) => (r ? `$${r.min}–${r.max}` : undefined);

/** Hardware bolted on for speed and power. It is part of the saved bike: Build and the ride use it too. */
export function ModsLab() {
  const [bay, setBay] = useState<string>("fairing");
  /* The side sticker writes this field; the 3D preview below reads it for wheel spin and wind. */
  const [throttle] = useLabField("mods", "throttle", 0);
  const save = useLabFields("mods");
  const build = usePlannedBuild();
  const mods = build.mods ?? NO_MODS;
  /** The bike without a second motor, which is what a second motor is measured against. */
  const ridden = useSavedBuild().choices;
  const gear = buildScore({ ...ridden, mods: { ...NO_MODS, ...ridden.mods, second: 0 } });
  const now = useMemo(() => planBuild(build), [build]);
  const bare = useMemo(() => planBuild({ ...build, mods: NO_MODS }), [build]);
  /** The open mod taken off, with every other one left on. */
  const without = useMemo(() => (bay in mods ? planBuild({ ...build, mods: { ...mods, [bay]: 0 } }) : now), [build, mods, bay, now]);
  const fitted = MOD_LIST.filter((m) => mods[m.id] > 0);
  const prices = fitted.map((m) => modLevel(m.id, mods).price);
  const cost = prices.reduce<{ min: number; max: number }>((n, r) => ({ min: n.min + (r?.min ?? 0), max: n.max + (r?.max ?? 0) }), { min: 0, max: 0 });

  useStage({ spin: Number(throttle) || 0, label: p.sceneLabel, choices: build });

  const bays: Bay[] = MOD_LIST.map((mod) => {
    const level = modLevel(mod.id, mods);
    const short = level.gear !== undefined && level.gear > gear;
    return {
      id: mod.id,
      icon: MOD_ICON[mod.id],
      label: mod.label,
      badge: mods[mod.id] ? 1 : 0,
      value: level.label,
      body: (
        <>
          <p>{mod.does}</p>
          <PartCards
            label={g.modLevel}
            value={String(mods[mod.id])}
            items={mod.levels.map((l, i) => ({
              id: String(i),
              label: l.label,
              sub: l.gear && l.gear > gear ? `${l.includes}. ${p.gearBefore}${l.gear}` : l.includes,
              price: usd(l.price),
            }))}
            onPick={(id) => save({ [mod.id]: Number(id) })}
          />
          {short ? <p className="gar-applies">{`${p.gearNote}${level.gear}. ${p.gearHave}${gear}.`}</p> : null}
          {mods[mod.id] ? <Gains title={p.worth} rows={[...speedRows(without.top, now.top), { label: g.range, delta: now.cruise.rangeMiles - without.cruise.rangeMiles, unit: "mi", digits: 1 }]} /> : null}
          <div
            className="lab-reading"
            style={(mod.severity === "danger" ? { "--lab-status": "var(--danger)", "--lab-ink": "var(--danger-soft)" } : { "--lab-status": "var(--warn)", "--lab-ink": "var(--warn-soft)" }) as CSSProperties}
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
      badge: fitted.length,
      value: fitted.length ? `${fitted.length} ${p.fittedTail}` : undefined,
      body: (
        <>
          <p>{fitted.length ? p.safetyBody : g.safetyEmpty}</p>
          {fitted.length ? <Gains title={p.allTitle} rows={speedRows(bare.top, now.top)} /> : null}
          {fitted.map((mod) => (
            <p key={mod.id} className="lab-reading" style={{ "--lab-status": "var(--danger)", "--lab-ink": "var(--danger-soft)" } as CSSProperties}>
              <span>
                <b>{mod.label}:</b> {mod.warning}
              </span>
            </p>
          ))}
          <button type="button" className="btn btn-ghost" onClick={() => save({ ...NO_MODS })} disabled={!fitted.length}>
            {p.reset}
          </button>
        </>
      ),
    },
    { id: "about", icon: "about", label: g.bays.about, body: <LabAbout id="mods" /> },
  );

  return (
    <>
      <Bays bays={bays} open={bay} onOpen={setBay} label={g.railMods} top={<p className="gar-applies">{modCount(mods) ? p.applies : p.appliesNone}</p>} />
      <Vitals
        items={[
          { label: g.top, value: now.top.topMph, unit: "mph", digits: 1, full: 90 },
          { label: g.peak, value: now.top.peakPowerW / 745.7, unit: "hp", digits: 1, full: 30 },
          { label: g.range, value: now.cruise.rangeMiles, unit: "mi", full: 120 },
          { label: p.cost, value: cost.max, unit: "", full: 3000, text: cost.max ? `$${cost.min}–${cost.max}${prices.some((r) => !r) ? "+" : ""}` : fitted.length ? p.noPrice : "$0" },
        ]}
        alert={fitted.find((m) => m.severity === "danger")?.label}
        onAlert={() => setBay("safety")}
      />
      <div className="gar-side">
        <ThrottleSticker lab="mods" topMph={now.top.topMph} compact />
      </div>
    </>
  );
}
