import { lazy, Suspense, useMemo, useState, useId, type CSSProperties, type ReactNode } from "react";
import {
  batteryPacks,
  bikeColors,
  buildSeries,
  controllers,
  DEFAULT_BIKE_COLOR_ID,
  DEFAULT_TREAD_ID,
  frames,
  motorKits,
  sprocketChoices,
  stockSprocket,
  stockSprocketId,
  suspensions,
  tireTreads,
  wheelChoices,
  buildEstimates,
} from "../../data/builds";
import { copy } from "../../data/copy";
import { useLabField } from "../../lib/customer";
import { packOf } from "../../data/packs";
import { planBuild, stockControllerOf, BUILD_DEFAULTS, type BuildIssue, type BuildChoices } from "../../lib/buildModel";
import { Slider, Tiles } from "./LimitLab";
import { packTint } from "../anim/rig";
import { rich } from "../ui/Rich";
import { Prose } from "../ui/Prose";
import { Roll } from "../ui/Roll";
import { LabResultCard } from "./LabConversion";
import { ThrottleSticker } from "./ThrottleSticker";
import { EMoto3D, type EMotoHighlight } from "../labs/EMoto3D";
import { FEATURES } from "../../config/features";
import { usePrefs } from "../../lib/usePrefs";
import { PartCompare, PartDetails, packOption } from "./PartSelect";
import { slotKey, slotLabel, useSavedBuildSlots } from "../../lib/savedBuild";

const VOLT = "var(--volt)";
const WARN = "var(--warn)";
const DANGER = "var(--danger)";
const BLUE = "var(--info)";
const CYAN = "var(--cyan)";
const FRAME = "var(--line-strong)";

/**
 * Power-based colour coding: a ramp from the page's own ink (low power) to the signal red
 * (high power), mixed from tokens so it follows the light theme the way a hardcoded
 * `rgb(255, x, x)` never can. Used for motors, controllers, and batteries to show relative
 * power at a glance.
 */
function powerColor(watts: number, maxWatts: number = 10000): string {
  const intensity = Math.min(1, watts / maxWatts);
  return `color-mix(in oklab, var(--danger) ${Math.round(intensity * 68)}%, var(--text-2))`;
}

const RideYourSetup = lazy(() => import("../../ride/RideYourSetup"));

const p = copy.labs.build.panel;
const bp = copy.labs.brandPick;
/* The long current explanation from the limits lab: battery current vs phase current. */
const limitPanel = copy.labs.limits.panel;

/** "Showing 9 motors" when a brand is picked, "All 35 motors" when it is not. */
const brandCount = (filter: string, shown: number, total: number, noun: string) =>
  `${filter ? bp.showingBefore : bp.allBefore}${filter ? shown : total} ${noun}`;

const brandHint = (noun: string) => `${bp.hintBefore}${noun}${bp.hintAfter}`;

/**
 * The build lab: a parts list in, a range and a bill out.
 *
 * It is deliberately not a shop. There is no cart and no stock, because the honest
 * version of "what would this cost" is a dated street price and a warning that shipping
 * and sales move it. What the page *can* do credibly is show the relationships: that
 * assist level swings range more than any part on the list, that cruising faster buys
 * you nothing but air resistance, and that a kit wound for 48V is not a 96V kit.
 */
function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="lab-group">
      <div className="lab-group-title">{title}</div>
      {children}
    </div>
  );
}

/**
 * A parts picker: pick first, read more only if needed.
 *
 * Native `<select>`, because a phone gives it a real picker sheet, working keyboard
 * behaviour and a screen-reader announcement for free. The visible rows under it carry
 * only what a buyer compares (price, watts, amps, volts, weight); the long note and
 * explanation live in a sibling "More details" disclosure so opening it never changes
 * the selected part. Compatibility warnings stay outside this component, always shown.
 */
function Pick({
  label,
  items,
  value,
  onPick,
  spec,
  rows,
  note,
  hint,
  details,
  meta,
  accent = VOLT,
}: {
  label: string;
  items: { id: string; label: string; priceUsd?: number; itemColor?: string }[];
  value: string;
  onPick: (id: string) => void;
  spec?: string;
  rows?: { label: string; value: string }[];
  note?: string;
  hint?: string;
  details?: ReactNode;
  /** Top-right figure for filters, e.g. "All 35 motors". */
  meta?: string;
  accent?: string;
}) {
  const chosen = items.find((i) => i.id === value);
  const selectId = useId();
  const hasMore = !!(note || hint || details);
  return (
    <div className="lab-fieldgroup">
      <div className="lab-slider-top">
        <label htmlFor={selectId} className="t-kicker lab-fieldgroup-label">
          {label}
        </label>
        {meta ? (
          <span className="lab-slider-unit lab-fieldgroup-meta">{meta}</span>
        ) : chosen?.priceUsd !== undefined ? (
          <span className="lab-slider-unit" style={{ color: accent }}>
            ${chosen.priceUsd.toLocaleString("en-US")}
          </span>
        ) : null}
      </div>
      <select
        id={selectId}
        value={value}
        onChange={(ev) => onPick(ev.target.value)}
        className="lab-select"
        style={{ "--lab-accent": accent, color: chosen?.itemColor || undefined } as CSSProperties}
      >
        {items.map((i) => (
          <option key={i.id} value={i.id} style={{ color: i.itemColor || "var(--text)" }}>
            {i.label}
            {i.priceUsd !== undefined ? ` - $${i.priceUsd.toLocaleString("en-US")}` : ""}
          </option>
        ))}
      </select>
      {rows && rows.length > 0 ? <PartCompare rows={rows} /> : null}
      {spec && <span className="lab-spec">{spec}</span>}
      {hasMore && (
        <PartDetails>
          {note ? <span className="lab-itemnote">{rich(note)}</span> : null}
          {hint ? <span className="lab-slider-hint">{hint}</span> : null}
          {details}
        </PartDetails>
      )}
    </div>
  );
}

/**
 * Interactive part legend. The same chips name the colours on the 3D bike and act
 * as a highlight switch: pressing one lights that part up on the e-moto, pressing
 * it again clears the highlight. Buttons with aria-pressed so it is usable from
 * the keyboard and never relies on colour alone.
 */
function RigLegend({
  volts,
  active,
  onPick,
}: {
  volts: number;
  active: EMotoHighlight;
  onPick: (next: EMotoHighlight) => void;
}) {
  const l = p.legend;
  const chips: { id: Exclude<EMotoHighlight, null>; c: string; t: string }[] = [
    { id: "frame", c: FRAME, t: l.frame },
    { id: "motor", c: VOLT, t: l.motor },
    { id: "battery", c: packTint(volts), t: l.pack },
    { id: "suspension", c: CYAN, t: l.suspension },
    { id: "controller", c: "var(--rose)", t: l.controller },
    { id: "wheels", c: "var(--art-3)", t: l.tire },
  ];
  return (
    <div className="lab-legend" role="group" aria-label="Light up a part on the 3D bike">
      {chips.map((chip) => {
        const on = active === chip.id;
        return (
          <button
            key={chip.t}
            type="button"
            className={`chip lab-legend-chip${on ? " is-on" : ""}`}
            aria-pressed={on}
            title={on ? "Show every part" : `Light up the ${chip.t.toLowerCase()}`}
            onClick={() => onPick(on ? null : chip.id)}
          >
            <span aria-hidden className="lab-legend-swatch" style={{ "--lab-swatch": chip.c } as CSSProperties} />
            {chip.t}
          </button>
        );
      })}
    </div>
  );
}

/** The four answers, on screen while the controls move. */
function Headline({
  range,
  top,
  hours,
  cost,
  cruiseMph,
}: {
  range: number;
  top: number;
  hours: number;
  cost: number;
  cruiseMph: number;
}) {
  const tiles = [
    { l: p.tiles.range, v: Math.round(range).toString(), unit: p.milesUnit, note: `${p.tiles.rangeNote} · ${p.tiles.throttleOnlyNote}`, tone: range < 8 ? DANGER : range < 20 ? WARN : VOLT },
    { l: p.tiles.top, v: top.toFixed(1), unit: p.speedUnit, note: p.tiles.topNote, tone: "var(--text)" },
    { l: p.tiles.time, v: hours.toFixed(1), unit: p.hoursUnit, note: `${p.tiles.timeNoteBefore}${Math.round(cruiseMph)}${p.tiles.timeNoteAfter}`, tone: BLUE },
    { l: p.tiles.cost, v: `$${cost.toLocaleString("en-US")}`, unit: "", note: p.tiles.costNote, tone: CYAN },
  ];
  return (
    <div className="lab-headplate">
      {tiles.map((t) => (
        <div key={t.l} className="panel-flat lab-tile" style={{ "--lab-tone": t.tone } as CSSProperties}>
          <div className="lab-tile-label">{t.l}</div>
          <div className="lab-tile-value is-lead">
            <Roll value={t.v} />
            {t.unit && <span className="lab-tile-unit"> {t.unit}</span>}
          </div>
          <div className="lab-tile-note">{t.note}</div>
        </div>
      ))}
    </div>
  );
}

/**
 * One card, one problem.
 *
 * The model reports a kind and the numbers behind it; every word here comes from
 * `copy.labs.build.panel.issues`. That split is the whole reason a warning can be
 * reworded from a phone: the check that fires lives in the maths, the sentence it
 * produces lives with the rest of the page's prose. Numbers go in `figures` rather
 * than inside the sentence, so a reworded warning cannot accidentally drop the
 * measurement that justifies it.
 */
function issueText(issue: BuildIssue): { lead: string; body: string; figures: string } {
  const s = p.issues;
  const n = issue.numbers;
  switch (issue.kind) {
    case "voltage":
      return {
        lead: s.voltageLead,
        body: s.voltageBody,
        figures: `${s.voltageFig} ${n[0]}–${n[1]}V · ${s.voltageFig2} ${n[2]}V`,
      };
    case "overvoltage":
      return {
        lead: s.overvoltageLead,
        body: s.overvoltageBody,
        figures: `${s.overvoltageFig} ${n[0]}V · ${s.overvoltageFig2} ${n[1]}V`,
      };
    case "light":
      return {
        lead: s.lightLead,
        body: s.lightBody,
        figures: `${s.lightFig} ${n[0]} lb · ${s.lightFig2} ${n[1]} lb`,
      };
    case "starved":
      return {
        lead: s.starvedLead,
        body: s.starvedBody,
        figures: `${s.starvedFig} ${Math.round(n[0])}A · ${s.starvedFig2} ${Math.round(n[1])}A`,
      };
    case "clamped":
      return {
        lead: s.clampedLead,
        body: s.clampedBody,
        figures: `${s.clampedFig} ${Math.round(n[0])} mph · ${s.clampedFig2} ${n[1].toFixed(1)} mph`,
      };
    case "rough":
      return { lead: s.roughLead, body: s.roughBody, figures: `${s.roughFig} ${n[1]} mph` };
  }
}

export function BuildLab() {
  const prefs = usePrefs();
  const savedSlots = useSavedBuildSlots();
  const [rigHighlight, setRigHighlight] = useState<EMotoHighlight>(null);
  /* The ride always launches the exact choices object on screen; a saved slot launches its
     own snapshot, so picking Build 2 never loads whichever build was edited last. */
  const [ridingChoices, setRidingChoices] = useState<BuildChoices | null>(null);
  const [, setSlot1] = useLabField("buildSaved", "slot1", "");
  const [, setSlot2] = useLabField("buildSaved", "slot2", "");
  const [, setSlot3] = useLabField("buildSaved", "slot3", "");
  const [, setSlot4] = useLabField("buildSaved", "slot4", "");
  const slotSetters = [setSlot1, setSlot2, setSlot3, setSlot4];
  const [motorId, setMotorId] = useLabField("build", "motorId", BUILD_DEFAULTS.motorId);
  const [controllerId, setControllerId] = useLabField("build", "controllerId", BUILD_DEFAULTS.controllerId);
  const [wheelId, setWheelId] = useLabField("build", "wheelId", BUILD_DEFAULTS.wheelId);
  const [frontWheelId, setFrontWheelId] = useLabField("build", "frontWheelId", BUILD_DEFAULTS.frontWheelId ?? "");
  const [frameId, setFrameId] = useLabField("build", "frameId", "dirt");
  const [treadId, setTreadId] = useLabField("build", "treadId", DEFAULT_TREAD_ID);
  const [colorId, setColorId] = useLabField("build", "colorId", DEFAULT_BIKE_COLOR_ID);
  const [suspId, setSuspId] = useLabField("build", "suspId", BUILD_DEFAULTS.suspId);
  const [sprocketId, setSprocketId] = useLabField("build", "sprocketId", BUILD_DEFAULTS.sprocketId ?? "");
  const [series, setSeries] = useLabField("build", "series", BUILD_DEFAULTS.series);
  const [ampHours, setAmpHours] = useLabField("build", "ampHours", BUILD_DEFAULTS.ampHours);
  const [batteryId, setBatteryId] = useLabField("build", "batteryId", BUILD_DEFAULTS.batteryId ?? "");
  const [cruiseMph, setCruiseMph] = useLabField("build", "cruiseMph", BUILD_DEFAULTS.cruiseMph);
  const [weightLb, setWeightLb] = useLabField("build", "weightLb", BUILD_DEFAULTS.weightLb);
  const [budgetUsd, setBudgetUsd] = useLabField("build", "budgetUsd", BUILD_DEFAULTS.budgetUsd);
  const [motorBrandFilter, setMotorBrandFilter] = useState("");
  const [controllerBrandFilter, setControllerBrandFilter] = useState("");
  const [batteryBrandFilter, setBatteryBrandFilter] = useState("");

  /*
   * A named pack and a hand-sized pack are the same decision, so only one of them can be
   * standing at a time. Dragging either pack control drops the pin, which is what takes the
   * listing price off the bill - the price on a shelf belongs to the pack as sold.
   */
  const setSeriesCustom = (n: number) => {
    setBatteryId("");
    setSeries(n);
    setRigHighlight("battery");
  };
  const setAmpHoursCustom = (n: number) => {
    setBatteryId("");
    setAmpHours(n);
    setRigHighlight("battery");
  };
  const pickBattery = (id: string) => {
    const pack = batteryPacks.find((b) => b.id === id);
    setRigHighlight("battery");
    if (!pack) {
      setBatteryId("");
      return;
    }
    setBatteryId(pack.id);
    setSeries(pack.series);
    setAmpHours(pack.ampHours);
  };

  /* One exact BuildChoices object feeds the plan, the 3D preview and the ride. */
  const choices = useMemo<BuildChoices>(
    () => ({
      motorId,
      controllerId,
      wheelId,
      frontWheelId: frontWheelId || null,
      frameId,
      suspId,
      sprocketId: sprocketId || null,
      batteryId: batteryId || null,
      treadId,
      colorId,
      series,
      ampHours,
      cruiseMph,
      weightLb,
      budgetUsd,
    }),
    [motorId, controllerId, wheelId, frontWheelId, frameId, suspId, sprocketId, batteryId, treadId, colorId, series, ampHours, cruiseMph, weightLb, budgetUsd],
  );
  const plan = useMemo(() => planBuild(choices), [choices]);

  const kit = plan.kit;
  const ctrl = plan.ctrl;
  const cr = plan.cruise;
  const over = plan.cost.overUsd;
  const e = buildEstimates;
  const chosenBattery = batteryPacks.find((b) => b.id === batteryId) ?? null;
  /* The series slider works in index terms: the ladder is the pack names, not every cell count. */
  const seriesIndex = Math.max(
    0,
    buildSeries.reduce((best, s, i) => (Math.abs(s - series) < Math.abs(buildSeries[best] - series) ? i : best), 0),
  );

  const reset = () => {
    setMotorId(BUILD_DEFAULTS.motorId);
    setControllerId(BUILD_DEFAULTS.controllerId);
    setWheelId(BUILD_DEFAULTS.wheelId);
    setFrontWheelId(BUILD_DEFAULTS.frontWheelId ?? "");
    setFrameId("dirt");
    setTreadId(DEFAULT_TREAD_ID);
    setColorId(DEFAULT_BIKE_COLOR_ID);
    setSuspId(BUILD_DEFAULTS.suspId);
    setSprocketId(BUILD_DEFAULTS.sprocketId ?? "");
    setSeries(BUILD_DEFAULTS.series);
    setAmpHours(BUILD_DEFAULTS.ampHours);
    setBatteryId(BUILD_DEFAULTS.batteryId ?? "");
    setCruiseMph(BUILD_DEFAULTS.cruiseMph);
    setWeightLb(BUILD_DEFAULTS.weightLb);
    setBudgetUsd(BUILD_DEFAULTS.budgetUsd);
  };

  /**
   * Picking a motor also picks the box it arrives with, when there is one.
   *
   * A mid-drive's controller is not a separate purchase, so leaving a 140A e-moto box
   * selected after a switch to a TSDZ2 would be modelling a bike nobody can buy. A bare
   * hub keeps whatever is already chosen: there the controller genuinely is a decision.
   */
  const pickMotor = (id: string) => {
    setMotorId(id);
    setRigHighlight("motor");
    const stock = stockControllerOf(id);
    if (stock) setControllerId(stock);
  };

  /** The one sentence that says what the page is for, built out of editable fragments. */
  const reason =
    plan.top.limitReason === "limiter"
      ? `${p.reasonLimiterBefore}${ctrl.limiterMph}${p.reasonLimiterTail}`
      : plan.top.limitReason === "voltage"
        ? p.reasonVoltage
        : plan.top.limitReason === "power"
          ? p.reasonPower
          : p.reasonTorque;

  const verdict = (
    <>
      <b>{p.verdictLead}</b>
      {kit.brand} {kit.model} {p.verdictF1}
      <b>{cr.whPerMile.toFixed(1)} {p.whMiUnit}</b> {p.verdictF2}
      <b>{cr.mph.toFixed(0)}</b> {p.verdictF3}
      <b>{Math.round(plan.pack.usableWh)}Wh</b> {p.verdictF4}
      <b>{Math.round(cr.rangeMiles)}</b> {p.verdictF5}
      <b>{cr.hours.toFixed(1)}</b> {p.verdictF6}
      <b>{plan.top.topMph.toFixed(1)}</b>
      {p.verdictTail} {rich(reason)}
    </>
  );

  const touched = useMemo(() => {
    return (
      motorId !== BUILD_DEFAULTS.motorId ||
      controllerId !== BUILD_DEFAULTS.controllerId ||
      wheelId !== BUILD_DEFAULTS.wheelId ||
      frontWheelId !== (BUILD_DEFAULTS.frontWheelId ?? "") ||
      frameId !== "dirt" ||
      treadId !== DEFAULT_TREAD_ID ||
      colorId !== DEFAULT_BIKE_COLOR_ID ||
      suspId !== BUILD_DEFAULTS.suspId ||
      sprocketId !== (BUILD_DEFAULTS.sprocketId ?? "") ||
      series !== BUILD_DEFAULTS.series ||
      ampHours !== BUILD_DEFAULTS.ampHours ||
      batteryId !== (BUILD_DEFAULTS.batteryId ?? "") ||
      cruiseMph !== BUILD_DEFAULTS.cruiseMph ||
      weightLb !== BUILD_DEFAULTS.weightLb ||
      budgetUsd !== BUILD_DEFAULTS.budgetUsd
    );
  }, [motorId, controllerId, wheelId, frontWheelId, frameId, treadId, colorId, suspId, sprocketId, batteryId, series, ampHours, cruiseMph, weightLb, budgetUsd]);

  const saveCurrentBuild = () => {
    /* Fill the first free slot; when all four are taken, replace the oldest snapshot. */
    let id = "";
    for (let i = 0; i < 4; i++) {
      const key = slotKey(i);
      if (!savedSlots.some((s) => s.slot === key)) {
        id = key;
        break;
      }
    }
    if (!id) id = [...savedSlots].sort((a, b) => a.savedAt - b.savedAt)[0]?.slot ?? slotKey(0);
    const index = Number(id.replace("slot", "")) - 1;
    slotSetters[index]?.(JSON.stringify({ at: Date.now(), choices }));
  };
  const deleteSlot = (slot: string) => {
    const index = Number(slot.replace("slot", "")) - 1;
    slotSetters[index]?.("");
  };

  const resultCardData = useMemo(() => {
    return [
      { label: "Top speed", value: plan.top.topMph.toFixed(1), unit: "mph" },
      { label: "Range", value: Math.round(cr.rangeMiles).toString(), unit: "mi" },
      { label: "Cruise", value: cr.mph.toFixed(0), unit: "mph" },
      { label: "Total cost", value: `$${Math.round(plan.cost.totalUsd)}` },
    ];
  }, [plan, cr]);

  /*
   * The lab's own scene and the floating grip draw from this one object, so a picked tire or a
   * mid-drive cannot show up in the big picture and be missing from the small one.
   */
  /*
   * The grip in the floating sticker writes this same field, and the drawing below is what it
   * drives: the wheels and the scrolling road roll on the twist, so the demo lives on the bike the
   * reader actually built instead of on a second picture beside it.
   */
  const [throttle] = useLabField("build", "throttle", 0);

  return (
    <>
    <div className="build-wrap">
      <aside className="build-rail" aria-label="Throttle and ride">
        <ThrottleSticker lab="build" topMph={plan.top.topMph} compact />
        {FEATURES.rideYourSetup ? (
          <div className="build-ride">
            <button type="button" className="btn btn-primary build-ride-btn" onClick={() => setRidingChoices(choices)}>
              Try out your bike
            </button>
            <p className="muted build-ride-note">Simulation prototype - not real riding guidance.</p>
            <div className="build-saves">
              <button type="button" className="btn btn-ghost build-save-btn" onClick={saveCurrentBuild}>
                Save this build
              </button>
              {savedSlots.length ? (
                <ul className="build-save-list" aria-label="Saved builds">
                  {savedSlots.map((s) => (
                    <li key={s.slot} className="build-save-row">
                      <button
                        type="button"
                        className="build-save-load"
                        onClick={() => setRidingChoices(s.build.choices)}
                        title={`Ride ${s.build.summary}`}
                      >
                        <b>{slotLabel(s.slot)}</b> · {s.build.summary}
                      </button>
                      <button
                        type="button"
                        className="build-save-del"
                        aria-label={`Delete ${slotLabel(s.slot)}`}
                        onClick={() => deleteSlot(s.slot)}
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted build-ride-note">Save up to four builds and ride any one of them.</p>
              )}
            </div>
          </div>
        ) : null}
      </aside>

      <div className="panel lab-plate build-plate">
      <LabResultCard id="build" results={resultCardData} visible={touched} />
      <header className="lab-head">
        <div className="lab-head-row">
          <h2 className="t-h3">{p.h2}</h2>
          <span className="chip" style={{ color: WARN, borderColor: `color-mix(in oklab, ${WARN} 45%, transparent)` }}>
            {p.chip}
          </span>
          <span className="t-meta">
            {p.asOfBefore}
            {buildEstimates.asOf}
          </span>
        </div>
      </header>

      <div className="lab-grid lab-grid-wide">
        <div className="lab-col">
          <Group title={p.groups.parts}>
            {/* Motor brand filter and motor share one row on a laptop so both stay above the fold. */}
            <div className="lab-pick-pair">
            <Pick
              label={bp.motorLabel}
              items={[{ id: "", label: bp.all }, ...Array.from(new Set(motorKits.map((k) => k.brand))).map((x) => ({ id: x, label: x }))]}
              value={motorBrandFilter}
              onPick={setMotorBrandFilter}
              accent={VOLT}
              meta={brandCount(motorBrandFilter, motorKits.filter((k) => k.brand === motorBrandFilter).length, motorKits.length, bp.motors)}
              hint={brandHint(bp.motors)}
            />
            <Pick
              label={p.pickers.motor}
              items={motorKits.filter((k) => !motorBrandFilter || k.brand === motorBrandFilter).map((k) => ({ id: k.id, label: `${k.kind === "mid" ? "Mid drive" : "Hub"} · ${k.watts}W`, priceUsd: k.priceUsd, itemColor: powerColor(k.watts) }))}
              value={motorId}
              onPick={pickMotor}
              rows={[
                { label: "Watts", value: `${kit.watts.toLocaleString("en-US")}W` },
                { label: "KV", value: `${kit.kv} kv` },
                { label: "Added weight", value: `${kit.addedWeightLb} lb` },
                { label: "Wound for", value: `${packOf(kit.sMin).size.volts}–${packOf(kit.sMax).size.volts}${p.motorWoundTail}` },
              ]}
              note={kit.note}
              hint={p.kitHint}
            />
            </div>
            {/* Controller brand filter and box share one row; pack and phase current stay visible. */}
            <div className="lab-pick-pair">
            <Pick
              label={bp.controllerLabel}
              items={[{ id: "", label: bp.all }, ...Array.from(new Set(controllers.map((c) => c.brand))).map((x) => ({ id: x, label: x }))]}
              value={controllerBrandFilter}
              onPick={setControllerBrandFilter}
              accent={BLUE}
              meta={brandCount(controllerBrandFilter, controllers.filter((c) => c.brand === controllerBrandFilter).length, controllers.length, bp.controllers)}
              hint={brandHint(bp.controllers)}
            />
            <Pick
              label={p.pickers.controller}
              items={controllers.filter((c) => !controllerBrandFilter || c.brand === controllerBrandFilter).map((c) => ({ id: c.id, label: `${c.brand} ${c.model}`, priceUsd: c.priceUsd, itemColor: powerColor(c.phaseAmps * c.voltMax, 15000) }))}
              value={controllerId}
              onPick={(id) => {
                setControllerId(id);
                setRigHighlight("controller");
              }}
              accent={BLUE}
              rows={[
                { label: "From pack", value: `${ctrl.batteryAmps}A` },
                { label: "At windings", value: `${ctrl.phaseAmps}A` },
                { label: "Rated to", value: `${ctrl.voltMax}${p.ctrlVoltTail}` },
                {
                  label: "Limiter",
                  value: ctrl.limiterMph > 0 ? `${ctrl.limiterMph}${p.kitLimiterTail}` : p.kitNoLimiter,
                },
                ...(ctrl.app ? [{ label: "App", value: p.ctrlApp }] : []),
              ]}
              note={ctrl.note}
              hint={p.ctrlHint}
              details={
                <div className="lab-more-block">
                  <p className="lab-more-p">
                    <b>{limitPanel.battLabel}:</b> {limitPanel.battHint}
                  </p>
                  <p className="lab-more-p">
                    <b>{limitPanel.phaseLabel}:</b> {limitPanel.phaseHint}
                  </p>
                </div>
              }
            />
            </div>
            {/* Battery brand picker, then the pack itself - the ladder below sizes one by hand */}
            <Pick
              label={bp.batteryLabel}
              items={[{ id: "", label: bp.all }, ...Array.from(new Set(batteryPacks.map((b) => b.brand))).map((x) => ({ id: x, label: x }))]}
              value={batteryBrandFilter}
              onPick={setBatteryBrandFilter}
              accent={packTint(plan.pack.volts)}
              meta={brandCount(batteryBrandFilter, batteryPacks.filter((b) => b.brand === batteryBrandFilter).length, batteryPacks.length, bp.batteries)}
              hint={brandHint(bp.batteries)}
            />
            <Pick
              label={p.pickers.battery}
              items={[
                { id: "", label: bp.batteryNone },
                ...batteryPacks
                  .filter((b) => !batteryBrandFilter || b.brand === batteryBrandFilter)
                  .map((b) => ({
                    id: b.id,
                    label: packOption(b),
                    priceUsd: b.priceUsd ?? undefined,
                    itemColor: powerColor(b.series * buildEstimates.cellFullVolts * b.ampHours, 3000),
                  })),
              ]}
              value={batteryId}
              onPick={pickBattery}
              accent={packTint(plan.pack.volts)}
              spec={`${chosenBattery ? `${chosenBattery.voltsLabel} · ${chosenBattery.ampHours}Ah · ` : `${(series * e.cellNomVolts).toFixed(1)}V · ${ampHours.toFixed(1)}Ah · `}${Math.round(plan.pack.wattHours)}Wh · ${plan.pack.weightLb.toFixed(1)} lb${chosenBattery ? (plan.pack.priceEstimated ? p.batteryQuoteTail : p.batteryListedTail) : ""}`}
              note={chosenBattery?.note}
              hint={p.batteryHint}
            />
            <Pick
              label={p.pickers.pack}
              items={buildSeries.map((s) => ({
                id: String(s),
                label: `${packOf(s).size.volts}V · ${s}S`,
                priceUsd: Math.max(e.packFloorUsd, Math.round(s * e.cellNomVolts * ampHours * e.pricePerWh)),
                itemColor: powerColor(s * 4.2 * ampHours, 3000),
              }))}
              value={String(buildSeries[seriesIndex])}
              onPick={(id) => {
                const n = Number(id);
                if (!Number.isNaN(n)) setSeriesCustom(n);
              }}
              accent={packTint(plan.pack.volts)}
              spec={`${Math.round(plan.pack.wattHours)}Wh · ${p.packUsableBefore}${Math.round(plan.pack.usableWh)}${p.packUsableTail} · ${plan.pack.weightLb.toFixed(1)} lb`}
              hint={p.seriesHint}
            />
            <Pick
              label={p.pickers.tire}
              items={wheelChoices.map((w) => ({ id: w.id, label: w.label, priceUsd: w.priceUsd }))}
              value={wheelId}
              onPick={(id) => {
                setWheelId(id);
                setRigHighlight("wheels");
              }}
              accent={CYAN}
              spec={`${p.tireDiaBefore}${plan.wheel.tireDiameterIn}" · ${plan.wheel.widthIn}" ${p.tireWide}${p.tireCrrBefore}${plan.wheel.crr}`}
              note={plan.wheel.note}
              hint={p.wheelHint}
            />
            <Pick
              label="Front wheel"
              items={[{ id: "", label: "Same as rear" }, ...wheelChoices.map((w) => ({ id: w.id, label: w.label, priceUsd: w.priceUsd }))]}
              value={frontWheelId}
              onPick={(id) => {
                setFrontWheelId(id);
                setRigHighlight("wheels");
              }}
              accent={CYAN}
              spec={plan.frontWheel ? `${plan.frontWheel.tireDiameterIn}" · ${plan.frontWheel.widthIn}" wide` : "Matches rear wheel"}
              note={plan.frontWheel?.note ?? "One wheel size front and rear - the common setup"}
              hint="E-motos often run a smaller front wheel for quicker steering"
            />
            <Pick
              label={p.pickers.frame}
              items={frames.map((f) => ({ id: f.id, label: f.label, priceUsd: f.priceUsd }))}
              value={frameId}
              onPick={(id) => {
                setFrameId(id);
                setRigHighlight("frame");
              }}
              accent={FRAME}
              spec={`${p.frameClearBefore}${plan.frame.maxTireIn}"${p.frameClearTail} · ${plan.frame.addedWeightLb} lb${plan.frame.rearShock ? ` · ${p.frameRear}` : ` · ${p.frameRigid}`}`}
              note={plan.frame.note}
              hint={p.frameHint}
            />
            <Pick
              label="Tire tread"
              items={tireTreads.map((t) => ({ id: t.id, label: t.label }))}
              value={treadId}
              onPick={(id) => {
                setTreadId(id);
                setRigHighlight("wheels");
              }}
              accent={CYAN}
              spec={`Rolling drag x${(tireTreads.find((t) => t.id === treadId)?.factor ?? 1).toFixed(2)}`}
              note={tireTreads.find((t) => t.id === treadId)?.note}
              hint="Tread changes the tire's look and grip style. Wheel size stays on the wheel picker."
            />
            <Pick
              label="Frame colour"
              items={bikeColors.map((c) => ({ id: c.id, label: c.label }))}
              value={colorId}
              onPick={setColorId}
              accent={FRAME}
              hint="Illustrative finishes for the frame, forks and body parts."
            />
            <Pick
              label={p.pickers.suspension}
              items={suspensions.map((s) => ({ id: s.id, label: s.label, priceUsd: s.priceUsd }))}
              value={suspId}
              onPick={(id) => {
                setSuspId(id);
                setRigHighlight("suspension");
              }}
              accent={CYAN}
              spec={`${p.suspTravelBefore}${plan.susp.travelMm}${p.suspTravelTail}${plan.susp.rearMm ? ` + ${plan.susp.rearMm} mm` : ""} · ${plan.susp.addedWeightLb} lb`}
              note={plan.susp.note}
              hint={p.suspHint}
            />
            {kit.kind === "mid" ? (
              <Pick
                label={p.pickers.sprocket}
                items={sprocketChoices.map((s) => ({ id: s.id, label: s.label, priceUsd: s.priceUsd }))}
                value={sprocketId || stockSprocketId}
                onPick={(id) => {
                  setSprocketId(id);
                  setRigHighlight("wheels");
                }}
                accent={VOLT}
                spec={`${stockSprocket.front}T front / ${plan.sprocket?.teeth ?? stockSprocket.rear}T rear · ${p.gearRatioBefore}${plan.setup.ratio.toFixed(2)}:1`}
                note={plan.sprocket?.note ?? p.sprocketStockNote}
                hint={p.sprocketHint}
              />
            ) : (
              <p className="lab-setnote">{p.sprocketNoChain}</p>
            )}
          </Group>

          <Group title={p.groups.battery}>
            <Slider
              label={p.ahLabel}
              value={ampHours}
              min={4}
              max={e.packAhMax}
              step={0.4}
              digits={1}
              unit={p.ahUnit}
              onChange={setAmpHoursCustom}
              hint={p.ahHint}
              shown={`${ampHours.toFixed(1)} · ${Math.round(plan.pack.wattHours)}Wh (${p.whWord} ${Math.round(plan.pack.usableWh)}Wh)`}
            />
          </Group>

          <Group title={p.groups.ride}>
            <Slider
              label={p.cruiseLabel}
              value={cruiseMph}
              min={8}
              max={55}
              unit={p.speedUnit}
              onChange={setCruiseMph}
              hint={p.cruiseHint}
            />
            <Slider
              label={p.weightLabel}
              value={weightLb}
              min={120}
              max={400}
              step={5}
              unit="lb"
              accent={WARN}
              onChange={(v) => {
                setWeightLb(v);
                setRigHighlight("frame");
              }}
              hint={`${p.weightHint} ${p.partsWeighBefore}${Math.round(plan.partsWeightLb)}${p.partsWeighTail}`}
            />
          </Group>

          <Group title={p.groups.money}>
            <Slider
              label={p.budgetLabel}
              value={budgetUsd}
              min={600}
              max={14000}
              step={50}
              unit="$"
              accent={CYAN}
              onChange={setBudgetUsd}
              hint={p.budgetHint}
            />
            <button type="button" className="btn btn-ghost lab-reset" onClick={reset}>
              {p.resetCta}
            </button>
          </Group>
        </div>

        <div className="lab-col lab-col-results">
          <div className="panel-flat lab-rigbox build-rigbox">
            <div className="lab-well-title">{p.rigTitle}</div>
            <EMoto3D
              highlight={rigHighlight}
              spin={Number(throttle) || 0}
              quality={prefs.quality}
              label={p.rigLabel}
              choices={choices}
            />
            <RigLegend volts={plan.pack.volts} active={rigHighlight} onPick={setRigHighlight} />
          </div>
          <div className="lab-reading" style={{ "--lab-status": VOLT, "--lab-ink": "var(--volt-soft)" } as CSSProperties}>
            {verdict}
          </div>

          {plan.issues.map((issue) => {
            const t = issueText(issue);
            const bad = issue.kind === "voltage" || issue.kind === "overvoltage" || issue.kind === "starved";
            const tone = bad ? DANGER : WARN;
            return (
              <div
                key={issue.kind}
                className="lab-reading"
                style={{ "--lab-status": tone, "--lab-ink": bad ? "var(--danger-soft)" : "var(--warn-soft)" } as CSSProperties}
              >
                <span>
                  <b>{t.lead}</b>
                  {rich(t.body)}
                </span>
                <span className="lab-reading-figures">{t.figures}</span>
              </div>
            );
          })}

          <div className="panel-flat lab-costsheet">
            <div className="lab-cost-title">{p.costTitle}</div>
            <dl className="lab-cost-list">
              {plan.cost.lines.map((line) => (
                <div key={line.label} className="lab-cost-row">
                  <dt className="lab-cost-name">
                    {line.label}
                    <span className="lab-cost-sub">{line.note}</span>
                  </dt>
                  <dd className="t-num lab-cost-fig">
                    {p.dollarsUnit}
                    {line.usd.toLocaleString("en-US")}
                  </dd>
                </div>
              ))}
            </dl>
            <div className="lab-cost-total">
              <span className="lab-cost-total-name">{p.costTotal}</span>
              <span className="t-num lab-cost-total-fig" style={{ "--lab-tone": over > 0 ? WARN : VOLT } as CSSProperties}>
                <Roll value={`${p.dollarsUnit}${plan.cost.totalUsd.toLocaleString("en-US")}`} />
              </span>
            </div>
            <p className="muted lab-setnote">
              {p.costBudgetBefore}
              {p.dollarsUnit}
              {plan.cost.budgetUsd.toLocaleString("en-US")} ·{" "}
              {Math.abs(over) < 25 ? p.costEven : over > 0 ? `${p.costOver}${p.dollarsUnit}${Math.abs(Math.round(over)).toLocaleString("en-US")}` : `${p.costUnder}${p.dollarsUnit}${Math.abs(Math.round(over)).toLocaleString("en-US")}`}
            </p>
          </div>

          <Tiles
            items={[
              { l: p.tiles.range, v: `${Math.round(cr.rangeMiles)} ${p.milesUnit}`, note: `${cr.whPerMile.toFixed(1)} ${p.whMiUnit}`, tone: VOLT },
              { l: p.wattsWord, v: `${Math.round(cr.packW)} W`, note: p.wattsAll },
              { l: p.ampsWord, v: `${cr.amps.toFixed(0)} A`, note: `${cr.sagV.toFixed(1)} ${p.ampsSag}`, tone: cr.amps > ctrl.batteryAmps * 0.85 ? WARN : "var(--text)" },
              { l: p.energyWord, v: `${Math.round(plan.pack.wattHours)} Wh`, note: `${Math.round(plan.pack.usableWh)} ${p.whWord}`, tone: BLUE },
            ]}
          />
        </div>
      </div>

      <Headline range={cr.rangeMiles} top={plan.top.topMph} hours={cr.hours} cost={plan.cost.totalUsd} cruiseMph={cr.mph} />

      <details className="muted lab-note">
        <summary className="lab-summary">
          <b>{p.issues.footnoteLead}</b>
        </summary>
        <p className="lab-note-intro">{rich(p.body)}</p>
        <Prose text={p.issues.footnote} />
      </details>
      </div>
    </div>
    {ridingChoices ? (
      <Suspense fallback={<div className="ride-loading" role="status">Loading the ride…</div>}>
        <RideYourSetup choices={ridingChoices} onExit={() => setRidingChoices(null)} />
      </Suspense>
    ) : null}
    </>
  );
}
