import { useMemo, useState } from "react";
import { copy } from "../../data/copy";
import { LUBES, SUSPENSION_PRESETS, TUNE_DIALS, TUNE_STOCK, type LubeId, type Tune, type TuneNumber } from "../../data/tunes";
import { allMotors, planBuild } from "../../lib/buildModel";
import { useLabField, useLabFields } from "../../lib/customer";
import { useSavedBuild, usePlannedBuild, useSetup } from "../../lib/savedBuild";
import { chainGain, isStockTune } from "../../lib/setup";
import { barLean, barTurn, softGrip, suspensionFeel } from "../../ride/rideModel";
import { Bays, PartCards, Vitals, type Bay } from "../garage/Bays";
import { LabAbout } from "../garage/LabAbout";
import { Gains } from "../garage/Gains";
import { useJob, useStage } from "../garage/stage";
import type { EMotoHighlight } from "../labs/EMoto3D";
import type { SwapKind } from "../labs/garage";
import { Slider } from "./LabControls";
import { ThrottleSticker } from "./ThrottleSticker";

const p = copy.labs.tuning.panel;
const g = copy.labs.garage;

const BAY_AT: Record<string, { look: EMotoHighlight; kind: SwapKind }> = {
  suspension: { look: "suspension", kind: "suspension" },
  chain: { look: "wheels", kind: "sprocket" },
  tires: { look: "wheels", kind: "tires" },
  bars: { look: "frame", kind: "bars" },
  controller: { look: "controller", kind: "controller" },
  battery: { look: "battery", kind: "battery" },
};
const KEYS: Record<string, (keyof Tune)[]> = {
  suspension: ["preload", "compression", "rebound"],
  chain: ["slackMm", "alignMm", "lube"],
  tires: ["psi"],
  bars: ["barMm"],
  controller: ["launch", "power", "ramp", "regen", "limitMph", "field"],
  battery: ["chargePct", "cutoffV", "balanceMv", "packF"],
};

/**
 * Settings on the bike the rider already built, with nothing to buy. They are saved with the
 * build: the Build numbers and the ride both read them.
 */
export function TuningLab() {
  const [bay, setBay] = useState("suspension");
  const [look, setLook] = useState<EMotoHighlight>(null);
  const [job, act] = useJob();
  const [throttle] = useLabField("tuning", "throttle", 0);
  const save = useLabFields("tuning");
  const { tune } = useSetup();
  const looks = useSavedBuild().choices;
  const build = usePlannedBuild();
  const now = useMemo(() => planBuild(build), [build]);
  const before = useMemo(() => planBuild({ ...build, tune: TUNE_STOCK }), [build]);
  const kit = allMotors.find((m) => m.id === build.motorId);
  const hasChain = kit?.kind === "mid";

  const set = (part: Partial<Tune>, what: string) => {
    save(part);
    act(BAY_AT[bay]?.kind ?? "controller", TUNE_LABEL[bay] ?? g.settingTitle, what);
  };
  const reset = (keys: (keyof Tune)[]) => set(Object.fromEntries(keys.map((k) => [k, TUNE_STOCK[k]])), p.reset);

  const dial = (key: TuneNumber, unit: string, extra: { value?: number; shown?: string; max?: number } = {}) => {
    const d = TUNE_DIALS[key];
    const value = extra.value ?? tune[key];
    return (
      <Slider
        label={d.label}
        value={value}
        min={d.min}
        max={extra.max ?? d.max}
        step={d.step}
        digits={d.step < 0.1 ? 2 : d.step < 1 ? 1 : 0}
        unit={unit}
        shown={extra.shown}
        onChange={(v) => set({ [key]: v }, `${d.label}: ${v} ${unit}`)}
        hint={d.does}
      />
    );
  };

  useStage({
    highlight: look,
    spin: Number(throttle) || 0,
    label: copy.labs.build.panel.rigLabel,
    choices: build,
    job,
    onSettled: () => setLook(null),
  });

  const feel = suspensionFeel({ ...looks, tune });
  const stockFeel = suspensionFeel({ ...looks, tune: TUNE_STOCK });
  const share = (a: number, b: number) => Math.round((a / b - 1) * 100);
  const preset = SUSPENSION_PRESETS.find((s) => s.preload === tune.preload && s.compression === tune.compression && s.rebound === tune.rebound);
  const limit = tune.limitMph < 0 ? now.ctrl.limiterMph : tune.limitMph;
  const lube = LUBES.find((l) => l.id === tune.lube) ?? LUBES[1];

  const foot = (id: string) => (
    <button type="button" className="btn btn-ghost" onClick={() => reset(KEYS[id])} disabled={KEYS[id].every((k) => tune[k] === TUNE_STOCK[k])}>
      {p.reset}
    </button>
  );
  const changed = (id: string) => KEYS[id].filter((k) => tune[k] !== TUNE_STOCK[k]).length;

  const bays: Bay[] = [
    {
      id: "suspension",
      icon: "suspension",
      label: g.bays.suspension,
      value: preset?.label ?? p.custom,
      badge: changed("suspension"),
      body: (
        <>
          <PartCards
            label={p.presets}
            items={SUSPENSION_PRESETS.map((s) => ({ id: s.id, label: s.label, sub: s.note }))}
            value={preset?.id ?? ""}
            onPick={(id) => {
              const s = SUSPENSION_PRESETS.find((x) => x.id === id);
              if (s) set({ preload: s.preload, compression: s.compression, rebound: s.rebound }, s.label);
            }}
          />
          <Gains
            title={p.feelTitle}
            rows={[
              { label: p.feel.landing, delta: share(feel.landing, stockFeel.landing), unit: "%" },
              { label: p.feel.soak, delta: share(feel.soak, stockFeel.soak), unit: "%" },
              { label: p.feel.hold, delta: share(feel.hold, stockFeel.hold), unit: "%" },
            ]}
          />
          {dial("preload", p.clicks)}
          {dial("compression", p.clicks)}
          {dial("rebound", p.clicks)}
          {foot("suspension")}
        </>
      ),
    },
    {
      id: "chain",
      icon: "chain",
      label: g.bays.chain,
      value: hasChain ? lube.label : p.noChainShort,
      badge: hasChain ? changed("chain") : 0,
      body: hasChain ? (
        <>
          <Gains title={p.gainTitle} rows={[{ label: p.feel.chain, delta: (chainGain(tune) - 1) * 100, unit: "%", digits: 1 }, ...speedRows(before.top, now.top)]} />
          {dial("slackMm", "mm")}
          {dial("alignMm", "mm")}
          <PartCards
            label={p.lube}
            items={LUBES.map((l) => ({ id: l.id, label: l.label, sub: l.note }))}
            value={tune.lube}
            onPick={(id) => set({ lube: id as LubeId }, LUBES.find((l) => l.id === id)?.label ?? "")}
          />
          {foot("chain")}
        </>
      ) : (
        <p>{p.noChain}</p>
      ),
    },
    {
      id: "tires",
      icon: "wheels",
      label: g.bays.tires,
      value: `${tune.psi} psi`,
      badge: changed("tires"),
      body: (
        <>
          {dial("psi", "psi")}
          <Gains
            title={p.gainTitle}
            rows={[
              { label: g.range, delta: now.cruise.rangeMiles - before.cruise.rangeMiles, unit: "mi", digits: 1 },
              { label: p.feel.loose, delta: Math.round((softGrip(tune.psi) - 1) * 100), unit: "%" },
            ]}
          />
          {foot("tires")}
        </>
      ),
    },
    {
      id: "bars",
      icon: "bars",
      label: g.bays.bars,
      value: tune.barMm ? `${tune.barMm > 0 ? "+" : ""}${tune.barMm} mm` : g.stock,
      badge: changed("bars"),
      body: (
        <>
          {dial("barMm", "mm")}
          <Gains
            title={p.gainTitle}
            rows={[
              { label: p.feel.lean, delta: Math.round((barLean(tune.barMm) - 1) * 100), unit: "%" },
              { label: p.feel.turn, delta: Math.round((barTurn(tune.barMm) - 1) * 100), unit: "%" },
              ...speedRows(before.top, now.top),
            ]}
          />
          {foot("bars")}
        </>
      ),
    },
    {
      id: "controller",
      icon: "controller",
      label: g.bays.controller,
      value: limit ? `${p.limited} ${limit} mph` : p.unlimited,
      badge: changed("controller"),
      body: (
        <>
          <Gains title={p.gainTitle} rows={speedRows(before.top, now.top)} />
          {dial("launch", "%")}
          {dial("power", "%")}
          {dial("ramp", "s")}
          {dial("regen", "%")}
          {dial("limitMph", limit ? "mph" : "", { value: limit, shown: limit ? undefined : p.off })}
          {dial("field", "%")}
          <p className="t-meta">{p.ratingNote}</p>
          {foot("controller")}
        </>
      ),
    },
    {
      id: "battery",
      icon: "battery",
      label: g.bays.battery,
      value: `${p.chargedTo} ${tune.chargePct}%`,
      badge: changed("battery"),
      body: (
        <>
          <Gains title={p.gainTitle} rows={[{ label: g.range, delta: now.cruise.rangeMiles - before.cruise.rangeMiles, unit: "mi", digits: 1 }, ...speedRows(before.top, now.top)]} />
          {dial("chargePct", "%")}
          {dial("cutoffV", "V")}
          {dial("balanceMv", "mV")}
          {dial("packF", "°F")}
          {foot("battery")}
        </>
      ),
    },
    { id: "about", icon: "about", label: g.bays.about, body: <LabAbout id="tuning" /> },
  ];

  return (
    <>
      <Bays
        bays={bays}
        open={bay}
        onOpen={(id) => {
          setBay(id);
          setLook(BAY_AT[id]?.look ?? null);
        }}
        label={g.railTune}
        top={
          <p className="gar-applies">
            {isStockTune(tune) ? p.appliesStock : p.applies}
          </p>
        }
      />
      <Vitals
        items={[
          { label: g.top, value: now.top.topMph, unit: "mph", digits: 1, full: 90 },
          { label: g.torque, value: now.top.launchTorqueNm, unit: "N·m", full: 400 },
          { label: g.peak, value: now.top.peakPowerW / 745.7, unit: "hp", digits: 1, full: 30 },
          { label: g.range, value: now.cruise.rangeMiles, unit: "mi", full: 120 },
        ]}
      />
      <div className="gar-side">
        <ThrottleSticker lab="tuning" topMph={now.top.topMph} compact />
      </div>
    </>
  );
}

const TUNE_LABEL: Record<string, string> = { suspension: g.bays.suspension, chain: g.bays.chain, tires: g.bays.tires, bars: g.bays.bars, controller: g.bays.controller, battery: g.bays.battery };
type Figures = { topMph: number; peakPowerW: number; launchTorqueNm: number };
/** Speed, power and pull against the same bike before. */
export const speedRows = (a: Figures, b: Figures) => [
  { label: g.top, delta: b.topMph - a.topMph, unit: "mph", digits: 1 },
  { label: g.peak, delta: (b.peakPowerW - a.peakPowerW) / 745.7, unit: "hp", digits: 1 },
  { label: g.torque, delta: b.launchTorqueNm - a.launchTorqueNm, unit: "N·m" },
];
