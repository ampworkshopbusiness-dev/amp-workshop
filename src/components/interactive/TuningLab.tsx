import { useMemo, useState, type ReactNode } from "react";
import {
  batteryPacks,
  buildEstimates,
  controllers,
  motorKits,
  wheelChoices,
} from "../../data/builds";
import { copy } from "../../data/copy";
import {
  TUNE_CONTROLS,
  TUNE_LIMITS,
  TUNE_OBJECTIVES,
  TUNE_POSTURES,
  TUNE_SERIES,
  TUNE_TEXTURES,
  type TuneObjectiveId,
} from "../../data/tunes";
import { useLabField } from "../../lib/customer";
import { affiliateUrl } from "../money/Parts";
import {
  TUNE_DEFAULTS,
  applyTuneChanges,
  controlValue,
  planTune,
  tuneOf,
  withControl,
  type TuneConfig,
  type TuneIssue,
} from "../../lib/tuneModel";
import { Slider } from "./LimitLab";
import { rich } from "../ui/Rich";
import { Prose } from "../ui/Prose";
import { Roll } from "../ui/Roll";
import { Scene } from "../anim/Scene";
import { LabResultCard } from "./LabConversion";
import { ThrottleSticker } from "./ThrottleSticker";
import { packOption } from "./PartSelect";

const VOLT = "var(--volt)";
const WARN = "var(--warn)";
const DANGER = "var(--danger)";
const BLUE = "var(--info)";

/**
 * Power-based color coding: gradient from white (low power) to intense red (high power).
 * Used for motors, controllers, and batteries to show relative power at a glance.
 */
function powerColor(watts: number, maxWatts: number = 10000): string {
  const intensity = Math.min(1, watts / maxWatts);
  // Interpolate from white (low) to soft red (high) - not pure red, more like rose
  const r = 255;
  const g = Math.round(255 - intensity * 140); // Stop at 115 instead of 0
  const b = Math.round(255 - intensity * 140); // Stop at 115 instead of 0
  return `rgb(${r}, ${g}, ${b})`;
}

const p = copy.labs.tuning.panel;
const bp = copy.labs.brandPick;

/** "Showing 9 motors" when a brand is picked, "All 35 motors" when it is not. */
const brandCount = (filter: string, shown: number, total: number, noun: string) =>
  `${filter ? bp.showingBefore : bp.allBefore}${filter ? shown : total} ${noun}`;
const OBJECTIVES = Object.keys(TUNE_OBJECTIVES) as TuneObjectiveId[];
const HARD = new Set(["overvolt", "wound", "clearance"]);

function Group({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <section className="panel-flat" style={{ padding: 14, display: "grid", gap: 13 }}>
      <div style={{ display: "grid", gap: 4 }}>
        <h3 className="t-kicker" style={{ margin: 0, color: "var(--muted)" }}>
          {title}
        </h3>
        <p className="muted" style={{ margin: 0, fontSize: 12.8, lineHeight: 1.5 }}>
          {rich(note)}
        </p>
      </div>
      {children}
    </section>
  );
}

function Field({ hot, children }: { hot: boolean; children: ReactNode }) {
  return (
    <div
      style={{
        display: "grid",
        gap: 7,
        padding: hot ? "9px 10px" : 0,
        margin: hot ? "-9px -10px" : 0,
        border: `1px solid ${hot ? `color-mix(in oklab, ${WARN} 58%, transparent)` : "transparent"}`,
        borderRadius: 10,
        background: hot ? `color-mix(in oklab, ${WARN} 8%, transparent)` : "transparent",
      }}
    >
      {children}
    </div>
  );
}

function Pick({
  label,
  items,
  value,
  onPick,
  note,
  accent = VOLT,
}: {
  label: string;
  items: { id: string; label: string; itemColor?: string }[];
  value: string;
  onPick: (id: string) => void;
  note?: string;
  accent?: string;
}) {
  const chosen = items.find((i) => i.id === value);
  return (
    <div style={{ display: "grid", gap: 6 }}>
      <label className="t-kicker" style={{ margin: 0, color: "var(--muted)" }}>
        {label}
      </label>
      <select
        value={value}
        onChange={(event) => onPick(event.target.value)}
        aria-label={label}
        style={{
          width: "100%",
          minHeight: 44,
          padding: "10px 12px",
          fontSize: 14,
          borderRadius: 10,
          background: "var(--panel)",
          color: chosen?.itemColor || "var(--text)",
          border: `1px solid color-mix(in oklab, ${accent} 38%, var(--line))`,
        }}
      >
        {items.map((item) => (
          <option key={item.id} value={item.id} style={{ color: item.itemColor || "var(--text)" }}>
            {item.label}
          </option>
        ))}
      </select>
      {note && (
        <span className="muted" style={{ fontSize: 12.4, lineHeight: 1.5 }}>
          {rich(note)}
        </span>
      )}
    </div>
  );
}

function partLabel(part: { brand: string; model: string }) {
  return `${part.brand} ${part.model}`;
}

function valueText(id: string, value: number | string): string {
  switch (id) {
    case "motor":
      return partLabel(motorKits.find((m) => m.id === value) ?? motorKits[0]);
    case "controller":
      return partLabel(controllers.find((c) => c.id === value) ?? controllers[0]);
    case "wheel":
      return wheelChoices.find((w) => w.id === value)?.label ?? String(value);
    case "posture":
      return TUNE_POSTURES.find((posture) => posture.id === value)?.label ?? String(value);
    case "series":
      return `${value}${p.units.series}`;
    case "ampHours":
      return `${Number(value).toLocaleString("en-US")} ${p.units.ampHours}`;
    case "batteryAmps":
    case "phaseAmps":
      return `${value} ${p.units.amps}`;
    case "pressure":
      return `${value} ${p.units.pressure}`;
    case "weight":
      return `${value} ${p.units.weight}`;
    case "gear":
      return `${Number(value).toFixed(2)}${p.units.gear}`;
    case "limiter":
      return Number(value) === 0 ? p.off : `${value} ${p.units.speed}`;
    case "cruiseMph":
      return `${value} ${p.units.speed}`;
    default:
      return String(value);
  }
}

function issueText(issue: TuneIssue): { lead: string; body: string; figures: string } {
  const s = p.issues;
  const n = issue.numbers;
  switch (issue.kind) {
    case "overvolt":
      return { lead: s.overvoltLead, body: s.overvoltBody, figures: `${s.overvoltFig} ${n[0]}${p.units.volts} · ${s.overvoltFig2} ${n[1]}${p.units.volts}` };
    case "wound":
      return { lead: s.woundLead, body: s.woundBody, figures: `${s.woundFig} ${n[0]}${p.units.series} · ${s.woundFig2} ${n[1]}${p.units.series}–${n[2]}${p.units.series}` };
    case "harsh":
      return { lead: s.harshLead, body: s.harshBody, figures: `${s.harshFig} ${n[0]} · ${s.harshFig2} ${n[1]}` };
    case "rating":
      return { lead: s.ratingLead, body: s.ratingBody, figures: `${s.ratingFig} ${Math.round(n[0])} ${p.units.speed} · ${s.ratingFig2} ${Math.round(n[1])} ${p.units.speed}` };
    case "class":
      return { lead: s.classLead, body: s.classBody, figures: `${s.classFig} ${Math.round(n[0])} ${p.units.speed} · ${s.classFig2} ${Math.round(n[1])} ${p.units.speed}` };
    case "speedo":
      return {
        lead: s.speedoLead,
        body: s.speedoBody,
        figures: `${s.speedoFig} ${n[0]}% · ${s.speedoFig2} ${n[1]} ${p.units.speed} / ${n[2]} ${p.units.speed}`,
      };
    case "nochange":
      return {
        lead: s.nochangeLead,
        body: s.nochangeBody,
        figures: `${s.nochangeFig} ${n[0]} ${p.units.speed} · ${s.nochangeFig2} ${n[1]} ${p.units.speed}`,
      };
    case "cruise":
      return {
        lead: s.cruiseLead,
        body: s.cruiseBody,
        figures: `${s.cruiseFig} ${n[0]} ${p.units.speed} · ${s.cruiseFig2} ${n[1]} ${p.units.speed}`,
      };
    case "wall":
      return {
        lead: s.wallLead,
        body: s.wallBody,
        figures: `${s.wallFig} ${n[0]} · ${s.wallFig2} ${n[1]} · ${s.wallFig3} ${n[2]}${n[3] ? ` · ${s.wallFig4} ${n[3]} ${s.wallHpTail}` : ""}`,
      };
  }
}

function Delta({ label, value, unit, digits = 1 }: { label: string; value: number; unit: string; digits?: number }) {
  const dead = Number(value.toFixed(digits)) === 0;
  const tone = dead ? "var(--muted)" : value > 0 ? VOLT : DANGER;
  const text = dead ? (0).toFixed(digits) : `${value > 0 ? "+" : ""}${value.toFixed(digits)}`;
  return (
    <span style={{ fontSize: 12.2, color: "var(--muted-2)", whiteSpace: "nowrap" }}>
      {label} <span style={{ fontFamily: "var(--font-mono)", color: tone }}>{text}</span> {unit}
    </span>
  );
}

export function TuningLab() {
  const [storedObjective, setObjective] = useLabField<TuneObjectiveId>("tuning", "objective", "speed");
  const objective: TuneObjectiveId = OBJECTIVES.includes(storedObjective) ? storedObjective : "speed";
  const spec = TUNE_OBJECTIVES[objective];
  const unit = p.units[objective];

  const [motor, setMotor] = useLabField("tuning", "motor", TUNE_DEFAULTS.motorId);
  const [controller, setController] = useLabField("tuning", "controller", TUNE_DEFAULTS.controllerId);
  const [wheel, setWheel] = useLabField("tuning", "wheel", TUNE_DEFAULTS.wheelId);
  const [posture, setPosture] = useLabField("tuning", "posture", TUNE_DEFAULTS.postureId);
  const [series, setSeries] = useLabField("tuning", "series", TUNE_DEFAULTS.series);
  const [ampHours, setAmpHours] = useLabField("tuning", "ampHours", TUNE_DEFAULTS.ampHours);
  /* Written by the grip in the floating sticker; it is what turns the wheel in the scene below. */
  const [throttle] = useLabField("tuning", "throttle", 0);
  const [battery, setBattery] = useLabField("tuning", "batteryId", TUNE_DEFAULTS.batteryId ?? "");
  const [batteryAmps, setBatteryAmps] = useLabField("tuning", "batteryAmps", TUNE_DEFAULTS.batteryAmps);
  const [phaseAmps, setPhaseAmps] = useLabField("tuning", "phaseAmps", TUNE_DEFAULTS.phaseAmps);
  const [limiter, setLimiter] = useLabField("tuning", "limiter", TUNE_DEFAULTS.limiterMph);
  const [pressure, setPressure] = useLabField("tuning", "pressure", TUNE_DEFAULTS.pressurePsi);
  const [texture, setTexture] = useLabField("tuning", "texture", TUNE_DEFAULTS.textureId);
  const [weight, setWeight] = useLabField("tuning", "weight", TUNE_DEFAULTS.weightLb);
  const [gear, setGear] = useLabField("tuning", "gear", TUNE_DEFAULTS.ratioMult);
  const [cruiseMph, setCruiseMph] = useLabField("tuning", "cruiseMph", TUNE_DEFAULTS.cruiseMph);
  const [speedTarget, setSpeedTarget] = useLabField("tuning", "targetSpeed", TUNE_OBJECTIVES.speed.start);
  const [torqueTarget, setTorqueTarget] = useLabField("tuning", "targetTorque", TUNE_OBJECTIVES.torque.start);
  const [powerTarget, setPowerTarget] = useLabField("tuning", "targetPower", TUNE_OBJECTIVES.power.start);
  const [rangeTarget, setRangeTarget] = useLabField("tuning", "targetRange", TUNE_OBJECTIVES.range.start);
  const [showAll, setShowAll] = useState(false);
  const [motorBrandFilter, setMotorBrandFilter] = useState("");
  const [controllerBrandFilter, setControllerBrandFilter] = useState("");
  const [batteryBrandFilter, setBatteryBrandFilter] = useState("");

  const cfg = useMemo<TuneConfig>(
    () => ({
      motorId: motorKits.some((m) => m.id === motor) ? motor : TUNE_DEFAULTS.motorId,
      controllerId: controllers.some((c) => c.id === controller) ? controller : TUNE_DEFAULTS.controllerId,
      wheelId: wheelChoices.some((w) => w.id === wheel) ? wheel : TUNE_DEFAULTS.wheelId,
      frontWheelId: null,
      sprocketId: null,
      batteryId: batteryPacks.some((b) => b.id === battery) ? battery : null,
      frameId: "dirt",
      postureId: TUNE_POSTURES.some((item) => item.id === posture) ? posture : TUNE_DEFAULTS.postureId,
      series: TUNE_SERIES.includes(series) ? series : TUNE_DEFAULTS.series,
      ampHours,
      batteryAmps,
      phaseAmps,
      limiterMph: limiter,
      pressurePsi: pressure,
      textureId: TUNE_TEXTURES.some((t) => t.id === texture) ? texture : TUNE_DEFAULTS.textureId,
      weightLb: weight,
      ratioMult: gear,
      cruiseMph,
      suspId: TUNE_DEFAULTS.suspId,
      budgetUsd: TUNE_DEFAULTS.budgetUsd,
    }),
    [motor, controller, battery, wheel, posture, series, ampHours, batteryAmps, phaseAmps, limiter, pressure, texture, weight, gear, cruiseMph],
  );

  const rawTarget = objective === "speed" ? speedTarget : objective === "torque" ? torqueTarget : objective === "power" ? powerTarget : rangeTarget;
  const target = Math.min(spec.max, Math.max(spec.min, rawTarget));
  const setTarget = objective === "speed" ? setSpeedTarget : objective === "torque" ? setTorqueTarget : objective === "power" ? setPowerTarget : setRangeTarget;
  const plan = useMemo(() => planTune(cfg, objective, target), [cfg, objective, target]);

  const applyCfg = (next: TuneConfig) => {
    setMotor(next.motorId);
    setController(next.controllerId);
    setWheel(next.wheelId);
    setPosture(next.postureId);
    setSeries(next.series);
    setAmpHours(next.ampHours);
    setBattery(next.batteryId ?? "");
    setBatteryAmps(next.batteryAmps);
    setPhaseAmps(next.phaseAmps);
    setLimiter(next.limiterMph);
    setPressure(next.pressurePsi);
    setTexture(next.textureId);
    setWeight(next.weightLb);
    setGear(next.ratioMult);
    setCruiseMph(next.cruiseMph);
  };

  const setControl = (id: string, value: number | string) => applyCfg(withControl(cfg, id, value));
  const hintMoves = plan.hints.map((hint) => ({
    ...hint,
    next: applyTuneChanges(cfg, [{ controlId: hint.controlId, to: hint.to }, ...hint.coupled]),
  }));
  const hot = new Set(hintMoves.flatMap((hint) => [hint.controlId, ...hint.coupled.map((change) => change.controlId)]));

  const chosenMotor = motorKits.find((m) => m.id === cfg.motorId) ?? motorKits[0];
  const chosenController = controllers.find((c) => c.id === cfg.controllerId) ?? controllers[0];
  const chosenBattery = batteryPacks.find((b) => b.id === cfg.batteryId) ?? null;
  const chosenWheel = wheelChoices.find((w) => w.id === cfg.wheelId) ?? wheelChoices[4];
  const seriesIndex = Math.max(0, TUNE_SERIES.indexOf(cfg.series));
  const currentValue = plan.now[TUNE_OBJECTIVES[objective].figure];
  const benchValue = plan.bench.now[TUNE_OBJECTIVES[objective].figure];
  const potentialValue = plan.potential ? plan.potential[TUNE_OBJECTIVES[objective].figure] : null;
  const figureText = (value: number | null) => value === null ? "—" : value.toLocaleString("en-US", { maximumFractionDigits: objective === "torque" || objective === "range" ? 0 : 1 });
  const rangeText = (value: number, held: boolean) => held ? Math.round(value).toLocaleString("en-US") : "—";

  const gearHint = chosenMotor.ratio <= 1
    ? p.gearLocked
    : chosenMotor.id === "bafang-bbs02"
      ? `${p.gearTeethBefore}${Math.round(44 * cfg.ratioMult)}T${p.gearTeethAfter}`
      : `${p.gearRatioBefore}${cfg.ratioMult.toFixed(2)}${p.gearRatioAfter}. ${p.gearUnsourced}`;

  const tiles = [
    { label: p.headline.current, note: p.headline.currentNote, value: figureText(currentValue), tone: VOLT },
    { label: p.headline.bench, note: p.headline.benchNote, value: plan.potential ? figureText(benchValue) : "—", tone: BLUE },
    { label: p.headline.potential, note: plan.potential ? p.headline.potentialNote : p.headline.invalid, value: figureText(potentialValue), tone: WARN },
  ];

  const touched = useMemo(() => {
    return (
      motor !== TUNE_DEFAULTS.motorId ||
      controller !== TUNE_DEFAULTS.controllerId ||
      wheel !== TUNE_DEFAULTS.wheelId ||
      posture !== TUNE_DEFAULTS.postureId ||
      series !== TUNE_DEFAULTS.series ||
      ampHours !== TUNE_DEFAULTS.ampHours ||
      battery !== (TUNE_DEFAULTS.batteryId ?? "") ||
      batteryAmps !== TUNE_DEFAULTS.batteryAmps ||
      phaseAmps !== TUNE_DEFAULTS.phaseAmps ||
      limiter !== TUNE_DEFAULTS.limiterMph ||
      pressure !== TUNE_DEFAULTS.pressurePsi ||
      texture !== TUNE_DEFAULTS.textureId ||
      weight !== TUNE_DEFAULTS.weightLb ||
      gear !== TUNE_DEFAULTS.ratioMult ||
      cruiseMph !== TUNE_DEFAULTS.cruiseMph
    );
  }, [motor, controller, battery, wheel, posture, series, ampHours, batteryAmps, phaseAmps, limiter, pressure, texture, weight, gear, cruiseMph]);

  const resultCardData = useMemo(() => {
    const nowMph = plan.now.mph;
    const nowTorque = plan.now.launchNm;
    const nowPower = plan.now.peakHp;
    const nowRange = plan.now.rangeMiles;
    return [
      { label: "Top speed", value: nowMph.toFixed(1), unit: "mph" },
      { label: "Launch torque", value: nowTorque.toFixed(1), unit: "Nm" },
      { label: "Peak power", value: nowPower.toFixed(2), unit: "hp" },
      { label: "Range", value: nowRange > 0 ? Math.round(nowRange).toString() : "—", unit: nowRange > 0 ? "mi" : undefined },
    ];
  }, [plan]);

  return (
    <div className="panel" style={{ padding: 20, display: "grid", gap: 18 }}>
      <LabResultCard id="tuning" results={resultCardData} visible={touched} />
      <ThrottleSticker lab="tuning" topMph={plan.now.mph} />
      <header style={{ display: "grid", gap: 6 }}>
        <div style={{ display: "flex", gap: 9, alignItems: "center", flexWrap: "wrap" }}>
          <h2 className="t-h3">{p.h2}</h2>
          <span className="chip" style={{ color: WARN, borderColor: `color-mix(in oklab, ${WARN} 45%, transparent)` }}>{p.chip}</span>
        </div>
        <p className="muted" style={{ margin: 0, fontSize: 14.6, lineHeight: 1.7, maxWidth: 760 }}>{rich(p.body)}</p>
        <button type="button" className="btn btn-ghost" onClick={() => applyCfg(TUNE_DEFAULTS)} style={{ padding: "9px 13px", fontSize: 13, justifySelf: "start" }}>
          {p.resetCta}
        </button>
      </header>

      <div style={{ display: "grid", gap: 18, gridTemplateColumns: "1fr", alignItems: "start" }}>
        <div style={{ display: "grid", gap: 16, minWidth: 0 }}>
          <Group title={p.objectiveTitle} note={p.objectiveNote}>
            <div style={{ display: "grid", gap: 7, gridTemplateColumns: "repeat(auto-fit, minmax(145px, 1fr))" }}>
          {OBJECTIVES.map((id) => {
            const item = p.objectives[id];
            const on = id === objective;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={on}
                onClick={() => setObjective(id)}
                className="btn"
                style={{
                  display: "grid",
                  gap: 4,
                  padding: "10px 12px",
                  minHeight: 44,
                  textAlign: "left",
                  lineHeight: 1.35,
                  background: on ? "var(--raise)" : "var(--panel)",
                  borderColor: on ? `color-mix(in oklab, ${VOLT} 55%, transparent)` : "var(--line)",
                  color: "var(--text)",
                }}
              >
                <span style={{ fontSize: 13.5, fontWeight: 680 }}>{item.label}</span>
                <span className="muted" style={{ fontSize: 11.8 }}>{item.blurb}</span>
              </button>
            );
          })}
        </div>
        <Slider
          label={p.objectives[objective].target}
          value={target}
          min={spec.min}
          max={spec.max}
          step={spec.step}
          digits={objective === "power" ? 1 : 0}
          unit={unit}
          accent={VOLT}
          onChange={setTarget}
          hint={p.targetHint}
        />
      </Group>

      <div style={{ display: "grid", gap: 8, gridTemplateColumns: "repeat(auto-fit, minmax(125px, 1fr))" }}>
        {tiles.map((tile) => (
          <div key={tile.label} className="panel-flat" style={{ padding: "10px 12px" }}>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.07em", textTransform: "uppercase", color: "var(--muted)" }}>{tile.label}</div>
            <div style={{ fontFamily: "var(--font-mono)", fontSize: 22, marginTop: 3, color: tile.tone }}>
              <Roll value={tile.value} />
              <span style={{ fontSize: 12.5, color: "var(--muted)" }}> {unit}</span>
            </div>
            <div className="muted" style={{ fontSize: 11.8, marginTop: 3, lineHeight: 1.45 }}>{tile.note}</div>
          </div>
        ))}
      </div>

      <div
        style={{
          border: `1px solid color-mix(in oklab, ${WARN} 40%, transparent)`,
          background: `color-mix(in oklab, ${WARN} 7%, transparent)`,
          borderRadius: 12,
          padding: "11px 13px",
          fontSize: 13.2,
          lineHeight: 1.6,
          color: "var(--warn-soft)",
        }}
      >
        {p.headline.wallBefore}
        <b style={{ fontFamily: "var(--font-mono)" }}>{plan.wall.toLocaleString("en-US")} {unit}</b>
        {p.headline.wallAfter}{TUNE_LIMITS.wallAsOf}{p.headline.wallEnd}
      </div>

      <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))", alignItems: "start" }}>
        <div style={{ display: "grid", gap: 12, minWidth: 0 }}>
          <Group title={p.groups.pack.title} note={p.groups.pack.note}>
            <Field hot={false}>
              <Pick
                label={bp.batteryLabel}
                value={batteryBrandFilter}
                onPick={setBatteryBrandFilter}
                items={[{ id: "", label: bp.all }, ...Array.from(new Set(batteryPacks.map((b) => b.brand))).map((x) => ({ id: x, label: x }))]}
                note={brandCount(batteryBrandFilter, batteryPacks.filter((b) => b.brand === batteryBrandFilter).length, batteryPacks.length, bp.batteries)}
              />
            </Field>
            <Field hot={hot.has("battery")}>
              <Pick
                label={TUNE_CONTROLS.pack.battery.label}
                value={cfg.batteryId ?? ""}
                onPick={(value) => setControl("battery", value)}
                items={[
                  { id: "", label: bp.batteryNone },
                  ...batteryPacks
                    .filter((b) => !batteryBrandFilter || b.brand === batteryBrandFilter)
                    .map((b) => ({ id: b.id, label: packOption(b) }))
                ]}
                note={chosenBattery ? chosenBattery.note : TUNE_CONTROLS.pack.battery.does}
              />
            </Field>
            <Field hot={hot.has("series")}>
              <Slider
                label={TUNE_CONTROLS.pack.series.label}
                value={seriesIndex}
                min={0}
                max={TUNE_SERIES.length - 1}
                shown={`${cfg.series}${p.units.series}`}
                unit={`${(cfg.series * buildEstimates.cellNomVolts).toFixed(0)}${p.units.volts}`}
                accent={VOLT}
                onChange={(index) => setControl("series", TUNE_SERIES[index])}
              />
            </Field>
            <Field hot={hot.has("ampHours")}>
              <Slider label={TUNE_CONTROLS.pack.ampHours.label} value={cfg.ampHours} min={4} max={buildEstimates.packAhMax} step={0.4} digits={1} unit={p.units.ampHours} accent={VOLT} onChange={(value) => setControl("ampHours", value)} />
            </Field>
            <Field hot={hot.has("batteryAmps")}>
              <Slider label={TUNE_CONTROLS.pack.batteryAmps.label} value={cfg.batteryAmps} min={5} max={200} unit={p.units.amps} accent={VOLT} onChange={(value) => setControl("batteryAmps", value)} />
            </Field>
          </Group>

          <Group title={p.groups.drive.title} note={p.groups.drive.note}>
            <Field hot={false}>
              <Pick
                label={bp.motorLabel}
                value={motorBrandFilter}
                onPick={setMotorBrandFilter}
                items={[{ id: "", label: bp.all }, ...Array.from(new Set(motorKits.map((m) => m.brand))).map((x) => ({ id: x, label: x }))]}
                note={brandCount(motorBrandFilter, motorKits.filter((m) => m.brand === motorBrandFilter).length, motorKits.length, bp.motors)}
              />
            </Field>
            <Field hot={hot.has("motor")}>
              <Pick
                label={TUNE_CONTROLS.drive.motor.label}
                value={cfg.motorId}
                onPick={(value) => setControl("motor", value)}
                items={motorKits.filter((m) => !motorBrandFilter || m.brand === motorBrandFilter).map((m) => ({ id: m.id, label: `${m.kind === "mid" ? "Mid drive" : "Hub"} · ${m.watts}W`, itemColor: powerColor(m.watts) }))}
                note={chosenMotor.note}
              />
            </Field>
            <Field hot={false}>
              <Pick
                label={bp.controllerLabel}
                value={controllerBrandFilter}
                onPick={setControllerBrandFilter}
                items={[{ id: "", label: bp.all }, ...Array.from(new Set(controllers.map((c) => c.brand))).map((x) => ({ id: x, label: x }))]}
                note={brandCount(controllerBrandFilter, controllers.filter((c) => c.brand === controllerBrandFilter).length, controllers.length, bp.controllers)}
              />
            </Field>
            <Field hot={hot.has("controller")}>
              <Pick
                label={TUNE_CONTROLS.drive.controller.label}
                value={cfg.controllerId}
                onPick={(value) => setControl("controller", value)}
                items={controllers.filter((c) => !controllerBrandFilter || c.brand === controllerBrandFilter).map((c) => ({ id: c.id, label: `${partLabel(c)} · ${c.batteryAmps}A · ${c.voltMax}V`, itemColor: powerColor(c.phaseAmps * c.voltMax, 15000) }))}
                note={chosenController.note}
              />
            </Field>
            <Field hot={hot.has("phaseAmps")}>
              <Slider label={TUNE_CONTROLS.drive.phaseAmps.label} value={cfg.phaseAmps} min={5} max={300} step={5} unit={p.units.amps} accent="var(--rose)" onChange={(value) => setControl("phaseAmps", value)} />
            </Field>
            <Field hot={hot.has("gear")}>
              {chosenMotor.kind !== "mid" ? (
                <div style={{ display: "grid", gap: 5 }}>
                  <span style={{ fontSize: 13, fontWeight: 650 }}>{TUNE_CONTROLS.drive.gear.label}</span>
                  <span className="muted" style={{ fontSize: 12.8, lineHeight: 1.5 }}>{p.gearHubOnly}</span>
                </div>
              ) : (
                <Slider label={TUNE_CONTROLS.drive.gear.label} value={cfg.ratioMult} min={TUNE_LIMITS.gearMinMult} max={TUNE_LIMITS.gearMaxMult} step={0.01} digits={2} unit={p.units.gear} accent={VOLT} onChange={(value) => setControl("gear", value)} hint={gearHint} />
              )}
            </Field>
            <Field hot={hot.has("limiter")}>
              <Slider label={TUNE_CONTROLS.drive.limiter.label} value={cfg.limiterMph} min={0} max={60} unit={p.units.speed} accent={WARN} onChange={(value) => setControl("limiter", value)} hint={TUNE_CONTROLS.drive.limiter.does} />
            </Field>
          </Group>

          <Group title={p.groups.rolling.title} note={p.groups.rolling.note}>
            <Field hot={hot.has("wheel")}>
              <Pick label={TUNE_CONTROLS.rolling.wheel.label} value={cfg.wheelId} onPick={(value) => setControl("wheel", value)} items={wheelChoices.map((w) => ({ id: w.id, label: `${w.label} · ${w.tireDiameterIn}"` }))} note={chosenWheel.note} />
            </Field>
            <Field hot={hot.has("pressure")}>
              <Slider label={TUNE_CONTROLS.rolling.pressure.label} value={cfg.pressurePsi} min={TUNE_LIMITS.pressureMinPsi} max={TUNE_LIMITS.pressureMaxPsi} unit={p.units.pressure} accent={VOLT} onChange={(value) => setControl("pressure", value)} />
            </Field>
            <Field hot={hot.has("texture")}>
              <Pick label={TUNE_CONTROLS.rolling.texture.label} value={cfg.textureId} onPick={(value) => setControl("texture", value)} items={TUNE_TEXTURES.map((t) => ({ id: t.id, label: t.label }))} note={TUNE_TEXTURES.find((t) => t.id === cfg.textureId)?.note} />
            </Field>
          </Group>

          <Group title={p.groups.rider.title} note={p.groups.rider.note}>
            <Field hot={hot.has("posture")}>
              <Pick label={TUNE_CONTROLS.rider.posture.label} value={cfg.postureId} onPick={(value) => setControl("posture", value)} items={TUNE_POSTURES.map((item) => ({ id: item.id, label: item.label }))} />
            </Field>
            <Field hot={hot.has("weight")}>
              <Slider label={TUNE_CONTROLS.rider.weight.label} value={cfg.weightLb} min={120} max={400} step={5} unit={p.units.weight} accent={VOLT} onChange={(value) => setControl("weight", value)} />
            </Field>
            <Field hot={hot.has("cruiseMph")}>
              <Slider label={TUNE_CONTROLS.rider.cruiseMph.label} value={cfg.cruiseMph} min={8} max={55} unit={p.units.speed} accent={BLUE} onChange={(value) => setControl("cruiseMph", value)} hint={TUNE_CONTROLS.rider.cruiseMph.verdict} />
            </Field>
          </Group>
        </div>

        <div style={{ display: "grid", gap: 14, minWidth: 0 }}>
          <div style={{ position: "sticky", top: 80, zIndex: 20 }}>
            <div style={{ position: "relative", border: "1px solid var(--line)", borderRadius: 12, overflow: "hidden", background: "var(--well-deep)" }}>
              <Scene
                animation="tune-gears"
                bare
                label={copy.labs.tuning.sceneLabel}
                motorKind={chosenMotor.kind}
                sprocketRatio={cfg.ratioMult}
                tireTexture={cfg.textureId}
                tireDiameterIn={chosenWheel.tireDiameterIn}
                batteryAmps={cfg.batteryAmps}
                phaseAmps={cfg.phaseAmps}
                weightLb={cfg.weightLb}
                speedMph={plan.now.mph}
                throttleSpin={Number(throttle) || 0}
              />
              {/* Stats overlay inside the animation box */}
              <div style={{ position: "absolute", bottom: 8, left: 8, right: 8, display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6, pointerEvents: "none" }}>
                {[
                  { label: p.tiles.top, value: plan.now.mph.toFixed(1), unit: p.units.speed, tone: VOLT },
                  { label: p.tiles.ceiling, value: plan.now.freeMph.toFixed(1), unit: p.units.speed, tone: BLUE },
                  { label: p.tiles.launch, value: plan.now.launchNm.toFixed(1), unit: p.units.torque, tone: "var(--rose)" },
                  { label: p.tiles.range, value: rangeText(plan.now.rangeMiles, plan.now.rangeHeld), unit: p.units.range, tone: "var(--info)" },
                ].map((tile) => (
                  <div key={tile.label} style={{ background: "rgba(10, 14, 18, 0.85)", backdropFilter: "blur(4px)", borderRadius: 6, padding: "5px 7px", border: "1px solid var(--line-soft)" }}>
                    <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--muted)" }}>{tile.label}</div>
                    <div style={{ fontFamily: "var(--font-mono)", fontSize: 14, color: tile.tone }}><Roll value={tile.value} /><span style={{ fontSize: 9, color: "var(--muted)" }}> {tile.unit}</span></div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <section className="panel-flat" style={{ padding: 13, display: "grid", gap: 10 }}>
            <div style={{ display: "grid", gap: 3 }}>
              <h3 className="t-kicker" style={{ margin: 0, color: WARN }}>{p.hints.title}</h3>
              <p className="muted" style={{ margin: 0, fontSize: 12.8, lineHeight: 1.5 }}>{rich(p.hints.note)}</p>
            </div>
            {!hintMoves.length && <p className="muted" style={{ margin: 0, fontSize: 13 }}>{p.hints.empty}</p>}
            {hintMoves.map((hint) => {
              const control = tuneOf(hint.controlId);
              if (!control) return null;
              const coupled = hint.coupled.map((change) => ({ ...change, control: tuneOf(change.controlId) }));
              const isMotor = hint.controlId === "motor";
              const isController = hint.controlId === "controller";
              const partName = isMotor
                ? motorKits.find((m) => m.id === hint.to)?.model
                : isController
                  ? controllers.find((c) => c.id === hint.to)?.model
                  : null;
              const amazonSearch = partName ? `${partName} e-bike ${isMotor ? "motor" : "controller"}` : null;
              return (
                <div key={`${hint.controlId}-${hint.to}`} style={{ border: `1px solid color-mix(in oklab, ${WARN} 52%, transparent)`, background: `color-mix(in oklab, ${WARN} 9%, transparent)`, borderRadius: 10, padding: "10px 11px", display: "grid", gap: 7 }}>
                  <div style={{ display: "flex", gap: 8, justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap" }}>
                    <b style={{ fontSize: 13.4 }}>{control.label}</b>
                    <span style={{ fontFamily: "var(--font-mono)", fontSize: 12.5, color: WARN }}>+{hint.gain.toLocaleString("en-US", { maximumFractionDigits: 1 })} {unit} {p.hints.gain}</span>
                  </div>
                  <div style={{ fontSize: 13, lineHeight: 1.5 }}>
                    {valueText(hint.controlId, controlValue(cfg, hint.controlId))} → <b>{valueText(hint.controlId, hint.to)}</b>
                  </div>
                  {coupled.length > 0 && (
                    <div className="muted" style={{ fontSize: 12, lineHeight: 1.5 }}>
                      {p.coupledLead}: {coupled.map((item) => `${item.control?.label}: ${valueText(item.controlId, item.from)} → ${valueText(item.controlId, item.to)}`).join(" · ")}
                    </div>
                  )}
                  <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                    <span className="chip" style={{ fontSize: 11, textTransform: "none", letterSpacing: 0 }}>{hint.controlId === "limiter" || hint.controlId === "pressure" || hint.controlId === "posture" || hint.controlId === "cruiseMph" ? p.hints.settingTag : p.hints.partTag}</span>
                    <button type="button" className="btn" onClick={() => applyCfg(hint.next)} style={{ padding: "8px 12px", minHeight: 40, fontSize: 12.8, borderColor: `color-mix(in oklab, ${WARN} 55%, transparent)`, color: "var(--warn-soft)" }}>{p.hints.tryCta}</button>
                    {amazonSearch && (
                      <a href={affiliateUrl(amazonSearch)} target="_blank" rel="noopener noreferrer sponsored" className="btn" style={{ padding: "8px 12px", minHeight: 40, fontSize: 12.8, textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 6, borderColor: `color-mix(in oklab, var(--volt) 55%, transparent)`, color: "var(--volt-soft)" }}>
                        Amazon
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </section>

          {plan.issues.map((issue) => {
            const text = issueText(issue);
            const tone = HARD.has(issue.kind) ? DANGER : WARN;
            return (
              <div key={issue.kind} style={{ border: `1px solid color-mix(in oklab, ${tone} 38%, transparent)`, background: `color-mix(in oklab, ${tone} 8%, transparent)`, borderRadius: 11, padding: "11px 12px", display: "grid", gap: 6, fontSize: 13.2, lineHeight: 1.6, color: HARD.has(issue.kind) ? "var(--danger-soft)" : "var(--warn-soft)" }}>
                <span><b>{text.lead}</b>{rich(text.body)}</span>
                <span style={{ fontFamily: "var(--font-mono)", fontSize: 11.8, opacity: 0.86 }}>{text.figures}</span>
              </div>
            );
          })}

          <section className="panel-flat" style={{ padding: 12, display: "grid", gap: 9 }}>
            <div style={{ display: "grid", gap: 3 }}>
              <h3 className="t-kicker" style={{ margin: 0, color: "var(--muted)" }}>{p.ledgerTitle}</h3>
              <p className="muted" style={{ margin: 0, fontSize: 12.6, lineHeight: 1.5 }}>{rich(p.ledgerNote)}</p>
            </div>
            <div style={{ borderTop: "1px solid var(--line)", paddingTop: 8, display: "grid", gap: 4 }}>
              <b style={{ fontSize: 13 }}>{p.stockRow}</b>
              <div style={{ display: "flex", gap: 9, flexWrap: "wrap" }}>
                <Delta label={p.cols.mph} value={plan.now.mph} unit={p.units.speed} />
                <Delta label={p.cols.launch} value={plan.now.launchNm} unit={p.units.torque} />
                <Delta label={p.cols.power} value={plan.now.peakHp} unit={p.units.power} />
                <Delta label={p.cols.range} value={plan.now.rangeMiles} unit={p.units.range} digits={0} />
              </div>
            </div>
            {!plan.changes.length && <p className="muted" style={{ margin: 0, fontSize: 12.8 }}>{p.emptyRows}</p>}
            {plan.changes.map((change) => {
              const control = tuneOf(change.controlId);
              return (
                <div key={change.controlId} style={{ borderTop: "1px solid var(--line-soft)", paddingTop: 8, display: "grid", gap: 4 }}>
                  <div style={{ display: "flex", gap: 8, justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap" }}>
                    <b style={{ fontSize: 12.8 }}>{control?.label}</b>
                    <span style={{ fontFamily: "var(--font-mono)", fontSize: 11.8, color: "var(--muted)" }}>{valueText(change.controlId, change.from)} → {valueText(change.controlId, change.to)}</span>
                  </div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <Delta label={p.cols.mph} value={change.delta.mph} unit={p.units.speed} />
                    <Delta label={p.cols.launch} value={change.delta.launchNm} unit={p.units.torque} />
                    <Delta label={p.cols.power} value={change.delta.peakHp} unit={p.units.power} />
                    <Delta label={p.cols.range} value={change.delta.rangeMiles} unit={p.units.range} digits={0} />
                  </div>
                </div>
              );
            })}
          </section>

          <section className="panel-flat" style={{ padding: 12, display: "grid", gap: 10 }}>
            <div style={{ display: "grid", gap: 3 }}>
              <h3 className="t-kicker" style={{ margin: 0, color: "var(--muted)" }}>{p.recipeTitle}</h3>
              <p className="muted" style={{ margin: 0, fontSize: 12.6, lineHeight: 1.5 }}>{rich(p.recipeNote)}</p>
            </div>
            {!plan.parts.steps.length && <p className="muted" style={{ margin: 0, fontSize: 12.8 }}>{p.recipeEmpty}</p>}
            {(showAll ? plan.parts.steps : plan.parts.steps.slice(0, 4)).map((step, index) => {
              const control = tuneOf(step.controlId);
              if (!control) return null;
              return (
                <div key={`${step.controlId}-${index}`} style={{ borderTop: "1px solid var(--line-soft)", paddingTop: 9, display: "grid", gap: 4 }}>
                  <div style={{ display: "flex", gap: 8, justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap" }}>
                    <b style={{ fontSize: 13.2 }}>{index + 1}. {control.label}</b>
                    <span style={{ fontFamily: "var(--font-mono)", fontSize: 11.8, color: VOLT }}>{figureText(step.now[TUNE_OBJECTIVES[objective].figure])} {unit}</span>
                  </div>
                  <div style={{ fontSize: 12.8, lineHeight: 1.5 }}>{valueText(step.controlId, step.from)} → <b>{valueText(step.controlId, step.to)}</b></div>
                  {step.coupled.map((change) => {
                    const coupledControl = tuneOf(change.controlId);
                    return (
                      <div key={change.controlId} className="muted" style={{ fontSize: 12, lineHeight: 1.5 }}>
                        {p.coupledLead}: {coupledControl?.label} · {valueText(change.controlId, change.from)} → {valueText(change.controlId, change.to)}
                      </div>
                    );
                  })}
                  <p style={{ margin: 0, fontSize: 12.8, lineHeight: 1.55 }}>{rich(control.does)}</p>
                  <p className="muted" style={{ margin: 0, fontSize: 12.2, lineHeight: 1.55 }}>{rich(control.verdict)}</p>
                  <p className="muted" style={{ margin: 0, fontSize: 11.8, lineHeight: 1.5 }}><b>{p.recipeSource}:</b> {rich(control.source)}</p>
                </div>
              );
            })}
            {plan.parts.steps.length > 4 && (
              <button type="button" className="btn btn-ghost" onClick={() => setShowAll((value) => !value)} style={{ justifySelf: "start", padding: "8px 11px", fontSize: 12.5 }}>
                {showAll ? p.showLess : `${p.showMore} (+${plan.parts.steps.length - 4})`}
              </button>
            )}
          </section>
        </div>
      </div>
        </div>
      </div>

      <div className="muted" style={{ margin: 0 }}>
        <Prose text={p.footnote} style={{ fontSize: 13, lineHeight: 1.65 }} />
      </div>
    </div>
  );
}
