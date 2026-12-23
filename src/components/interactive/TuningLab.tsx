import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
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
import { Slider } from "./LabControls";
import { rich } from "../ui/Rich";
import { Prose } from "../ui/Prose";
import { Roll } from "../ui/Roll";
import type { EMotoHighlight } from "../labs/EMoto3D";
import type { SwapKind } from "../labs/garage";
import { Bays, PartCards, Vitals, type Bay, type PartOption } from "../garage/Bays";
import { LabAbout } from "../garage/LabAbout";
import { useJob, useStage } from "../garage/stage";
import { allControllers, allMotors, allPacks, BUILD_DEFAULTS } from "../../lib/buildModel";
import { usePlannedBuild } from "../../lib/savedBuild";
import { controllerName, motorName, oneEach, packName } from "../../lib/partLabels";
import { packOf } from "../../data/packs";
import { ThrottleSticker } from "./ThrottleSticker";

const VOLT = "var(--volt)";
const WARN = "var(--warn)";
const DANGER = "var(--danger)";
const BLUE = "var(--info)";

const p = copy.labs.tuning.panel;
const g = copy.labs.garage;
/** The part a setting is acted out on. Parts from the catalog swap by themselves. */
const SETTING_AT: Record<string, SwapKind> = {
  batteryAmps: "controller",
  phaseAmps: "controller",
  limiter: "controller",
  gear: "sprocket",
  pressure: "tires",
  texture: "tires",
  posture: "seat",
  weight: "seat",
};
const BAY_LOOK: Record<string, EMotoHighlight> = { drive: "motor", pack: "battery", tires: "wheels" };
const bp = copy.labs.brandPick;

const OBJECTIVES = Object.keys(TUNE_OBJECTIVES) as TuneObjectiveId[];
const HARD = new Set(["overvolt", "wound", "clearance"]);

function Field({ hot, children }: { hot: boolean; children: ReactNode }) {
  return <div className={hot ? "lab-field is-hot" : "lab-field"}>{children}</div>;
}

function Pick({
  label,
  items,
  value,
  onPick,
  note,
}: {
  label: string;
  items: PartOption[];
  value: string;
  onPick: (id: string) => void;
  note?: string;
}) {
  return <PartCards label={label} items={items} value={value} onPick={onPick} note={note ? <p className="lab-more-p">{rich(note)}</p> : null} />;
}

function valueText(id: string, value: number | string): string {
  switch (id) {
    case "motor":
      return motorName(allMotors.find((m) => m.id === value) ?? motorKits[0]);
    case "controller":
      return controllerName(allControllers.find((c) => c.id === value) ?? controllers[0]);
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
    <span className="lab-delta">
      {label} <span className="lab-delta-value" style={{ color: tone }}>{text}</span> {unit}
    </span>
  );
}

export function TuningLab() {
  const [storedObjective, setObjective] = useLabField<TuneObjectiveId>("tuning", "objective", "speed");
  const objective: TuneObjectiveId = OBJECTIVES.includes(storedObjective) ? storedObjective : "speed";
  const spec = TUNE_OBJECTIVES[objective];
  const unit = p.units[objective];

  const [motor, setMotor] = useLabField("build", "motorId", BUILD_DEFAULTS.motorId);
  const [controller, setController] = useLabField("build", "controllerId", BUILD_DEFAULTS.controllerId);
  const [wheel, setWheel] = useLabField("build", "wheelId", BUILD_DEFAULTS.wheelId);
  const [posture, setPosture] = useLabField("tuning", "posture", TUNE_DEFAULTS.postureId);
  const [series, setSeries] = useLabField("build", "series", BUILD_DEFAULTS.series);
  const [ampHours, setAmpHours] = useLabField("build", "ampHours", BUILD_DEFAULTS.ampHours);
  const [throttle] = useLabField("tuning", "throttle", 0);
  const [battery, setBattery] = useLabField("build", "batteryId", BUILD_DEFAULTS.batteryId ?? "");
  const [batteryAmps, setBatteryAmps] = useLabField("tuning", "batteryAmps", TUNE_DEFAULTS.batteryAmps);
  const [phaseAmps, setPhaseAmps] = useLabField("tuning", "phaseAmps", TUNE_DEFAULTS.phaseAmps);
  const [limiter, setLimiter] = useLabField("tuning", "limiter", TUNE_DEFAULTS.limiterMph);
  const [pressure, setPressure] = useLabField("tuning", "pressure", TUNE_DEFAULTS.pressurePsi);
  const [texture, setTexture] = useLabField("build", "treadId", BUILD_DEFAULTS.treadId ?? "knobby");
  const [weight, setWeight] = useLabField("build", "weightLb", BUILD_DEFAULTS.weightLb);
  const [gear, setGear] = useLabField("tuning", "gear", TUNE_DEFAULTS.ratioMult);
  const [cruiseMph, setCruiseMph] = useLabField("build", "cruiseMph", BUILD_DEFAULTS.cruiseMph);
  const [speedTarget, setSpeedTarget] = useLabField("tuning", "targetSpeed", TUNE_OBJECTIVES.speed.start);
  const [torqueTarget, setTorqueTarget] = useLabField("tuning", "targetTorque", TUNE_OBJECTIVES.torque.start);
  const [powerTarget, setPowerTarget] = useLabField("tuning", "targetPower", TUNE_OBJECTIVES.power.start);
  const [rangeTarget, setRangeTarget] = useLabField("tuning", "targetRange", TUNE_OBJECTIVES.range.start);
  const [showAll, setShowAll] = useState(false);
  const [bay, setBay] = useState("goal");
  const [look, setLook] = useState<EMotoHighlight>(null);

  const cfg = useMemo<TuneConfig>(
    () => ({
      motorId: allMotors.some((m) => m.id === motor) ? motor : TUNE_DEFAULTS.motorId,
      controllerId: allControllers.some((c) => c.id === controller) ? controller : TUNE_DEFAULTS.controllerId,
      wheelId: wheelChoices.some((w) => w.id === wheel) ? wheel : TUNE_DEFAULTS.wheelId,
      frontWheelId: null,
      sprocketId: null,
      batteryId: allPacks.some((b) => b.id === battery) ? battery : null,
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

  /* The controller decides the amp limits, so a box fitted in another tab brings its own. */
  const [ampsFor, setAmpsFor] = useLabField("tuning", "ampsFor", "");
  useEffect(() => {
    if (ampsFor === cfg.controllerId) return;
    const c = allControllers.find((x) => x.id === cfg.controllerId) ?? controllers[0];
    setAmpsFor(cfg.controllerId);
    setBatteryAmps(c.batteryAmps);
    setPhaseAmps(c.phaseAmps);
    setLimiter(c.limiterMph);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cfg.controllerId, ampsFor]);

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

  const [job, act] = useJob();
  const setControl = (id: string, value: number | string) => {
    applyCfg(withControl(cfg, id, value));
    const kind = SETTING_AT[id];
    if (kind) act(kind, false, tuneOf(id)?.label ?? g.settingTitle, valueText(id, value));
  };
  /* Tuning resets the settings only: the parts belong to the build. */
  const resetSettings = () => {
    const c = allControllers.find((x) => x.id === cfg.controllerId) ?? controllers[0];
    applyCfg({
      ...cfg,
      batteryAmps: c.batteryAmps,
      phaseAmps: c.phaseAmps,
      limiterMph: c.limiterMph,
      pressurePsi: TUNE_DEFAULTS.pressurePsi,
      textureId: TUNE_DEFAULTS.textureId,
      postureId: TUNE_DEFAULTS.postureId,
      ratioMult: TUNE_DEFAULTS.ratioMult,
    });
    act("controller", false, g.settingTitle, p.resetCta);
  };
  const hintMoves = plan.hints.map((hint) => ({
    ...hint,
    next: applyTuneChanges(cfg, [{ controlId: hint.controlId, to: hint.to }, ...hint.coupled]),
  }));
  const hot = new Set(hintMoves.flatMap((hint) => [hint.controlId, ...hint.coupled.map((change) => change.controlId)]));

  const chosenMotor = allMotors.find((m) => m.id === cfg.motorId) ?? motorKits[0];
  const chosenWheel = wheelChoices.find((w) => w.id === cfg.wheelId) ?? wheelChoices[4];
  const seriesIndex = Math.max(0, TUNE_SERIES.indexOf(cfg.series));
  const currentValue = plan.now[TUNE_OBJECTIVES[objective].figure];
  const benchValue = plan.bench.now[TUNE_OBJECTIVES[objective].figure];
  const potentialValue = plan.potential ? plan.potential[TUNE_OBJECTIVES[objective].figure] : null;
  const figureText = (value: number | null) => value === null ? "—" : value.toLocaleString("en-US", { maximumFractionDigits: objective === "torque" || objective === "range" ? 0 : 1 });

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

  const planned = usePlannedBuild();
  useStage({
    highlight: look,
    spin: Number(throttle) || 0,
    label: copy.labs.build.panel.rigLabel,
    choices: planned,
    job,
    onSettled: () => setLook(null),
  });

  const motorChoices = oneEach([...motorKits].sort((a, b) => a.watts - b.watts), motorName, cfg.motorId, BUILD_DEFAULTS.motorId).map((m) => ({ id: m.id, label: motorName(m) }));
  const controllerChoices = oneEach([...controllers].sort((a, b) => a.batteryAmps - b.batteryAmps || a.phaseAmps - b.phaseAmps), controllerName, cfg.controllerId, BUILD_DEFAULTS.controllerId).map((c) => ({ id: c.id, label: controllerName(c) }));
  const packLabel = (b: { series: number; ampHours: number }) => packName(packOf(b.series).size.volts, b.ampHours);
  const packChoices = oneEach([...batteryPacks].sort((a, b) => a.series - b.series || a.ampHours - b.ampHours), packLabel, cfg.batteryId ?? "").map((b) => ({ id: b.id, label: packLabel(b) }));

  const bays: Bay[] = [
    {
      id: "goal",
      icon: "goal",
      label: g.bays.goal,
      value: p.objectives[objective].label,
      body: (
        <>
          <div className="lab-fieldgroup">
            <div className="gar-seg" role="group" aria-label={p.objectiveTitle}>
              {OBJECTIVES.map((id) => (
                <button key={id} type="button" aria-pressed={id === objective} onClick={() => setObjective(id)}>
                  {p.objectives[id].label}
                </button>
              ))}
            </div>
            <span className="muted lab-setnote">{p.objectives[objective].blurb}</span>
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
<div className="lab-readouts">
        {tiles.map((tile) => (
          <div key={tile.label} className="panel-flat lab-tile" style={{ "--lab-tone": tile.tone } as CSSProperties}>
            <div className="lab-tile-label">{tile.label}</div>
            <div className="lab-tile-value is-lead">
              <Roll value={tile.value} />
              <span className="lab-tile-unit"> {unit}</span>
            </div>
            <div className="lab-tile-note">{tile.note}</div>
          </div>
        ))}
      </div>

      <div className="lab-reading" style={{ "--lab-status": WARN, "--lab-ink": "var(--warn-soft)" } as CSSProperties}>
        {p.headline.wallBefore}
        <b className="is-fig">{plan.wall.toLocaleString("en-US")} {unit}</b>
        {p.headline.wallAfter}{TUNE_LIMITS.wallAsOf}{p.headline.wallEnd}
      </div>


          <button type="button" className="btn btn-ghost lab-reset" onClick={resetSettings}>
            {p.resetCta}
          </button>
        </>
      ),
    },
    {
      id: "moves",
      icon: "moves",
      label: g.bays.moves,
      badge: hintMoves.length,
      body: (
        <>
          <p className="lab-setnote">{rich(p.hints.note)}</p>
          {!hintMoves.length && <p className="muted lab-setnote">{p.hints.empty}</p>}
            {hintMoves.map((hint) => {
              const control = tuneOf(hint.controlId);
              if (!control) return null;
              const coupled = hint.coupled.map((change) => ({ ...change, control: tuneOf(change.controlId) }));
              const isMotor = hint.controlId === "motor";
              const isController = hint.controlId === "controller";
              const partName = isMotor
                ? allMotors.find((m) => m.id === hint.to)?.model
                : isController
                  ? allControllers.find((c) => c.id === hint.to)?.model
                  : null;
              const amazonSearch = partName ? `${partName} e-bike ${isMotor ? "motor" : "controller"}` : null;
              return (
                <div key={`${hint.controlId}-${hint.to}`} className="lab-hint">
                  <div className="lab-hint-head">
                    <b className="lab-hint-name">{control.label}</b>
                    <span className="lab-hint-gain">+{hint.gain.toLocaleString("en-US", { maximumFractionDigits: 1 })} {unit} {p.hints.gain}</span>
                  </div>
                  <div className="lab-hint-move">
                    {valueText(hint.controlId, controlValue(cfg, hint.controlId))} → <b>{valueText(hint.controlId, hint.to)}</b>
                  </div>
                  {coupled.length > 0 && (
                    <div className="lab-hint-coupled">
                      {p.coupledLead}: {coupled.map((item) => `${item.control?.label}: ${valueText(item.controlId, item.from)} → ${valueText(item.controlId, item.to)}`).join(" · ")}
                    </div>
                  )}
                  <div className="lab-hint-actions">
                    <span className="chip lab-tag">{hint.controlId === "limiter" || hint.controlId === "pressure" || hint.controlId === "posture" || hint.controlId === "cruiseMph" ? p.hints.settingTag : p.hints.partTag}</span>
                    <button type="button" className="btn lab-miniact is-try" onClick={() => applyCfg(hint.next)}>{p.hints.tryCta}</button>
                    {amazonSearch && (
                      <a href={affiliateUrl(amazonSearch)} target="_blank" rel="noopener noreferrer sponsored" className="btn lab-miniact is-shop">
                        Amazon
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
                      </a>
                    )}
                  </div>
                </div>
              );
            })}

          {plan.issues.map((issue) => {
            const text = issueText(issue);
            const tone = HARD.has(issue.kind) ? DANGER : WARN;
            return (
              <div
                key={issue.kind}
                className="lab-reading"
                style={{ "--lab-status": tone, "--lab-ink": HARD.has(issue.kind) ? "var(--danger-soft)" : "var(--warn-soft)" } as CSSProperties}
              >
                <span><b>{text.lead}</b>{rich(text.body)}</span>
                <span className="lab-reading-figures">{text.figures}</span>
              </div>
            );
          })}


        </>
      ),
    },
    {
      id: "drive",
      icon: "controller",
      label: g.bays.drive,
      value: motorName(chosenMotor),
      body: (
        <>
          
            <Field hot={hot.has("motor")}>
              <Pick
                label={TUNE_CONTROLS.drive.motor.label}
                value={cfg.motorId}
                onPick={(value) => setControl("motor", value)}
                items={motorChoices}
                note={TUNE_CONTROLS.drive.motor.does}
              />
            </Field>
            <Field hot={hot.has("controller")}>
              <Pick
                label={TUNE_CONTROLS.drive.controller.label}
                value={cfg.controllerId}
                onPick={(value) => setControl("controller", value)}
                items={controllerChoices}
                note={TUNE_CONTROLS.drive.controller.does}
              />
            </Field>
            <Field hot={hot.has("phaseAmps")}>
              <Slider label={TUNE_CONTROLS.drive.phaseAmps.label} value={cfg.phaseAmps} min={5} max={300} step={5} unit={p.units.amps} accent="var(--rose)" onChange={(value) => setControl("phaseAmps", value)} />
            </Field>
            <Field hot={hot.has("gear")}>
              {chosenMotor.kind !== "mid" ? (
                <div className="lab-fieldgroup">
                  <span className="lab-row-name">{TUNE_CONTROLS.drive.gear.label}</span>
                  <span className="muted lab-setnote">{p.gearHubOnly}</span>
                </div>
              ) : (
                <Slider label={TUNE_CONTROLS.drive.gear.label} value={cfg.ratioMult} min={TUNE_LIMITS.gearMinMult} max={TUNE_LIMITS.gearMaxMult} step={0.01} digits={2} unit={p.units.gear} accent={VOLT} onChange={(value) => setControl("gear", value)} hint={gearHint} />
              )}
            </Field>
            <Field hot={hot.has("limiter")}>
              <Slider label={TUNE_CONTROLS.drive.limiter.label} value={cfg.limiterMph} min={0} max={60} unit={p.units.speed} accent={WARN} onChange={(value) => setControl("limiter", value)} hint={TUNE_CONTROLS.drive.limiter.does} />
            </Field>

        </>
      ),
    },
    {
      id: "pack",
      icon: "battery",
      label: g.bays.pack,
      value: packName(packOf(cfg.series).size.volts, cfg.ampHours),
      body: (
        <>
          
            <Field hot={hot.has("battery")}>
              <Pick
                label={TUNE_CONTROLS.pack.battery.label}
                value={cfg.batteryId ?? ""}
                onPick={(value) => setControl("battery", value)}
                items={[
                  { id: "", label: bp.batteryNone },
                  ...packChoices
                ]}
                note={TUNE_CONTROLS.pack.battery.does}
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

        </>
      ),
    },
    {
      id: "tires",
      icon: "wheels",
      label: g.bays.tires,
      value: `${cfg.pressurePsi} ${p.units.pressure}`,
      body: (
        <>
                      <Field hot={hot.has("wheel")}>
              <Pick label={TUNE_CONTROLS.rolling.wheel.label} value={cfg.wheelId} onPick={(value) => setControl("wheel", value)} items={wheelChoices.map((w) => ({ id: w.id, label: w.label }))} note={chosenWheel.note} />
            </Field>
            <Field hot={hot.has("pressure")}>
              <Slider label={TUNE_CONTROLS.rolling.pressure.label} value={cfg.pressurePsi} min={TUNE_LIMITS.pressureMinPsi} max={TUNE_LIMITS.pressureMaxPsi} unit={p.units.pressure} accent={VOLT} onChange={(value) => setControl("pressure", value)} />
            </Field>
            <Field hot={hot.has("texture")}>
              <Pick label={TUNE_CONTROLS.rolling.texture.label} value={cfg.textureId} onPick={(value) => setControl("texture", value)} items={TUNE_TEXTURES.map((t) => ({ id: t.id, label: t.label }))} note={TUNE_TEXTURES.find((t) => t.id === cfg.textureId)?.note} />
            </Field>

        </>
      ),
    },
    {
      id: "rider",
      icon: "rider",
      label: g.bays.rider,
      value: `${cfg.weightLb} ${p.units.weight}`,
      body: (
        <>
                      <Field hot={hot.has("posture")}>
              <Pick label={TUNE_CONTROLS.rider.posture.label} value={cfg.postureId} onPick={(value) => setControl("posture", value)} items={TUNE_POSTURES.map((item) => ({ id: item.id, label: item.label }))} />
            </Field>
            <Field hot={hot.has("weight")}>
              <Slider label={TUNE_CONTROLS.rider.weight.label} value={cfg.weightLb} min={120} max={400} step={5} unit={p.units.weight} accent={VOLT} onChange={(value) => setControl("weight", value)} />
            </Field>
            <Field hot={hot.has("cruiseMph")}>
              <Slider label={TUNE_CONTROLS.rider.cruiseMph.label} value={cfg.cruiseMph} min={8} max={55} unit={p.units.speed} accent={BLUE} onChange={(value) => setControl("cruiseMph", value)} hint={TUNE_CONTROLS.rider.cruiseMph.verdict} />
            </Field>

        </>
      ),
    },
    {
      id: "plan",
      icon: "plan",
      label: g.bays.plan,
      body: (
        <>
          <p className="lab-setnote">{rich(p.recipeNote)}</p>
          {!plan.parts.steps.length && <p className="muted lab-setnote">{p.recipeEmpty}</p>}
            {(showAll ? plan.parts.steps : plan.parts.steps.slice(0, 4)).map((step, index) => {
              const control = tuneOf(step.controlId);
              if (!control) return null;
              return (
                <div key={`${step.controlId}-${index}`} className="lab-recipe-step">
                  <div className="lab-row-head">
                    <b className="lab-row-name">{index + 1}. {control.label}</b>
                    <span className="lab-recipe-fig">{figureText(step.now[TUNE_OBJECTIVES[objective].figure])} {unit}</span>
                  </div>
                  <div className="lab-recipe-move">{valueText(step.controlId, step.from)} → <b>{valueText(step.controlId, step.to)}</b></div>
                  {step.coupled.map((change) => {
                    const coupledControl = tuneOf(change.controlId);
                    return (
                      <div key={change.controlId} className="lab-hint-coupled">
                        {p.coupledLead}: {coupledControl?.label} · {valueText(change.controlId, change.from)} → {valueText(change.controlId, change.to)}
                      </div>
                    );
                  })}
                  <p className="lab-recipe-does">{rich(control.does)}</p>
                  <p className="muted lab-recipe-does">{rich(control.verdict)}</p>
                  <p className="lab-recipe-source"><b>{p.recipeSource}:</b> {rich(control.source)}</p>
                </div>
              );
            })}
            {plan.parts.steps.length > 4 && (
              <button type="button" className="btn btn-ghost lab-reset" onClick={() => setShowAll((value) => !value)}>
                {showAll ? p.showLess : `${p.showMore} (+${plan.parts.steps.length - 4})`}
              </button>
            )}

          <h3 className="gar-sub">{p.ledgerTitle}</h3>
          <div className="lab-row is-major">
              <b className="lab-row-name">{p.stockRow}</b>
              <div className="lab-deltas">
                <Delta label={p.cols.mph} value={plan.now.mph} unit={p.units.speed} />
                <Delta label={p.cols.launch} value={plan.now.launchNm} unit={p.units.torque} />
                <Delta label={p.cols.power} value={plan.now.peakHp} unit={p.units.power} />
                <Delta label={p.cols.range} value={plan.now.rangeMiles} unit={p.units.range} digits={0} />
              </div>
            </div>
            {!plan.changes.length && <p className="muted lab-setnote">{p.emptyRows}</p>}
            {plan.changes.map((change) => {
              const control = tuneOf(change.controlId);
              return (
                <div key={change.controlId} className="lab-row">
                  <div className="lab-row-head">
                    <b className="lab-row-name">{control?.label}</b>
                    <span className="lab-row-flow">{valueText(change.controlId, change.from)} → {valueText(change.controlId, change.to)}</span>
                  </div>
                  <div className="lab-deltas">
                    <Delta label={p.cols.mph} value={change.delta.mph} unit={p.units.speed} />
                    <Delta label={p.cols.launch} value={change.delta.launchNm} unit={p.units.torque} />
                    <Delta label={p.cols.power} value={change.delta.peakHp} unit={p.units.power} />
                    <Delta label={p.cols.range} value={change.delta.rangeMiles} unit={p.units.range} digits={0} />
                  </div>
                </div>
              );
            })}

          <Prose text={p.footnote} />
        </>
      ),
    },
    { id: "about", icon: "about", label: g.bays.about, body: <LabAbout id="tuning" /> },
  ];
  const hard = plan.issues.find((i) => HARD.has(i.kind));

  return (
    <>
      <Bays
        bays={bays}
        open={bay}
        onOpen={(id) => {
          setBay(id);
          setLook(BAY_LOOK[id] ?? null);
        }}
        label={g.railTune}
      />
      <Vitals
        items={[
          { label: g.top, value: plan.now.mph, unit: p.units.speed, digits: 1, full: 90 },
          { label: g.torque, value: plan.now.launchNm, unit: p.units.torque, full: 400 },
          { label: g.peak, value: plan.now.peakHp, unit: p.units.power, digits: 1, full: 30 },
          { label: g.range, value: plan.now.rangeHeld ? plan.now.rangeMiles : 0, unit: p.units.range, full: 120 },
        ]}
        alert={hard ? issueText(hard).lead : undefined}
        onAlert={() => setBay("moves")}
      />
      <div className="gar-side">
        <ThrottleSticker lab="tuning" topMph={plan.now.mph} compact />
      </div>
    </>
  );
}
