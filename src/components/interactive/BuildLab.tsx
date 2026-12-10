import { useMemo, useState, type ReactNode } from "react";
import {
  buildSeries,
  controllers,
  effortChoices,
  motorKits,
  sprocketChoices,
  stockSprocket,
  stockSprocketId,
  suspensions,
  wheelChoices,
  buildEstimates,
} from "../../data/builds";
import { copy } from "../../data/copy";
import { useLabField } from "../../lib/customer";
import { packOf } from "../../data/packs";
import { effortRanges, planBuild, stockControllerOf, BUILD_DEFAULTS, type BuildIssue } from "../../lib/buildModel";
import { Slider, Tiles } from "./LimitLab";
import { Scene } from "../anim/Scene";
import { packTint } from "../anim/rig";
import { rich } from "../ui/Rich";
import { Prose } from "../ui/Prose";
import { Roll } from "../ui/Roll";
import { LabResultCard } from "./LabConversion";

const VOLT = "var(--volt)";
const WARN = "var(--warn)";
const DANGER = "var(--danger)";
const BLUE = "var(--info)";
const CYAN = "var(--cyan)";
const FRAME = "var(--line-strong)";
const INK = "var(--art-3)";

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

const p = copy.labs.build.panel;
const bp = copy.labs.brandPick;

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
    <div style={{ display: "grid", gap: 12 }}>
      <div
        style={{
          fontSize: 11.5,
          fontWeight: 700,
          letterSpacing: "0.08em",
          textTransform: "uppercase",
          color: "var(--muted)",
          borderBottom: "1px solid var(--line-soft)",
          paddingBottom: 5,
        }}
      >
        {title}
      </div>
      {children}
    </div>
  );
}

/**
 * A row of buttons, still the right control for a short list.
 *
 * Only the parts pickers went to dropdowns, and only because they now run to fourteen
 * entries. Four ways of pedaling, visible at once and tappable in one press, beat a
 * control you have to open, read and close.
 */
function Chips({
  items,
  value,
  onPick,
  label,
  hint,
  accent = VOLT,
}: {
  items: { id: string; label: string }[];
  value: string;
  onPick: (id: string) => void;
  label?: string;
  hint?: string;
  accent?: string;
}) {
  return (
    <div style={{ display: "grid", gap: 6 }}>
      {label && (
        <span className="t-kicker" style={{ margin: 0, color: "var(--muted)" }}>
          {label}
        </span>
      )}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {items.map((item) => {
          const on = item.id === value;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={on}
              onClick={() => onPick(item.id)}
              className="btn"
              style={{
                padding: "9px 12px",
                minHeight: 44,
                fontSize: 13,
                textAlign: "left",
                lineHeight: 1.35,
                background: on ? "var(--raise)" : "var(--panel)",
                borderColor: on ? `color-mix(in oklab, ${accent} 55%, transparent)` : "var(--line)",
                color: "var(--text)",
              }}
            >
              {item.label}
            </button>
          );
        })}
      </div>
      {hint && (
        <span className="muted" style={{ fontSize: 12.8, lineHeight: 1.5 }}>
          {hint}
        </span>
      )}
    </div>
  );
}

/**
 * A parts picker: one row, whatever the list length.
 *
 * Native `<select>`, because a phone gives it a real picker sheet, working keyboard
 * behaviour and a screen-reader announcement for free, and because two of these lists
 * now run past a dozen entries - as chips that is three wrapped rows per list, which is
 * the reason the build lab stopped being readable on a narrow screen.
 *
 * The detail a chip used to carry goes underneath instead: price, the spec line that
 * matters for that part, and its note. A dropdown hides the list, so it must not also
 * hide what the chosen item actually is.
 */
function Pick({
  label,
  items,
  value,
  onPick,
  spec,
  note,
  hint,
  accent = VOLT,
}: {
  label: string;
  items: { id: string; label: string; priceUsd?: number; itemColor?: string }[];
  value: string;
  onPick: (id: string) => void;
  spec: string;
  note?: string;
  hint?: string;
  accent?: string;
}) {
  const chosen = items.find((i) => i.id === value);
  return (
    <div style={{ display: "grid", gap: 7 }}>
      <div style={{ display: "flex", gap: 10, alignItems: "center", justifyContent: "space-between" }}>
        <label className="t-kicker" style={{ margin: 0, color: "var(--muted)" }}>
          {label}
        </label>
        {chosen?.priceUsd !== undefined && (
          <span style={{ fontFamily: "var(--font-mono)", fontSize: 13, color: accent, whiteSpace: "nowrap" }}>
            ${chosen.priceUsd.toLocaleString("en-US")}
          </span>
        )}
      </div>
      <select
        value={value}
        onChange={(ev) => onPick(ev.target.value)}
        aria-label={label}
        style={{
          width: "100%",
          minHeight: 44,
          padding: "10px 12px",
          fontSize: 14,
          borderRadius: 10,
          background: "var(--panel)",
          color: chosen?.itemColor || "var(--text)",
          border: `1px solid color-mix(in oklab, ${accent} 40%, var(--line))`,
        }}
      >
        {items.map((i) => (
          <option key={i.id} value={i.id} style={{ color: i.itemColor || "var(--text)" }}>
            {i.label}
            {i.priceUsd !== undefined ? ` - $${i.priceUsd.toLocaleString("en-US")}` : ""}
          </option>
        ))}
      </select>
      <span style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--muted)", lineHeight: 1.5 }}>{spec}</span>
      {note && <span style={{ fontSize: 13, lineHeight: 1.55, color: "var(--muted-2)" }}>{rich(note)}</span>}
      {hint && (
        <span className="muted" style={{ fontSize: 12.8, lineHeight: 1.5 }}>
          {hint}
        </span>
      )}
    </div>
  );
}

/**
 * What each color in the drawing stands for.
 *
 * Six chips, because a color-coded diagram without a legend is a decoration. The pack
 * chip reads its own color from the same function the drawing uses, so the two cannot
 * drift apart.
 */
function RigLegend({ volts }: { volts: number }) {
  const l = p.legend;
  const chips = [
    { c: FRAME, t: l.frame },
    { c: VOLT, t: l.motor },
    { c: packTint(volts), t: l.pack },
    { c: CYAN, t: l.suspension },
    { c: "var(--rose)", t: l.controller },
    { c: "var(--art-3)", t: l.tire },
  ];
  return (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
      {chips.map((chip) => (
        <span
          key={chip.t}
          className="chip"
          style={{ fontSize: 11.8, textTransform: "none", letterSpacing: "0.01em", padding: "4px 9px", display: "inline-flex", gap: 6, alignItems: "center" }}
        >
          <span aria-hidden style={{ width: 9, height: 9, borderRadius: 3, background: chip.c, boxShadow: `0 0 0 1px color-mix(in oklab, ${chip.c} 60%, transparent)` }} />
          {chip.t}
        </span>
      ))}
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
    { l: p.tiles.range, v: Math.round(range).toString(), unit: p.milesUnit, note: p.tiles.rangeNote, tone: range < 8 ? DANGER : range < 20 ? WARN : VOLT },
    { l: p.tiles.top, v: top.toFixed(1), unit: p.speedUnit, note: p.tiles.topNote, tone: "var(--text)" },
    { l: p.tiles.time, v: hours.toFixed(1), unit: p.hoursUnit, note: `${p.tiles.timeNoteBefore}${Math.round(cruiseMph)}${p.tiles.timeNoteAfter}`, tone: BLUE },
    { l: p.tiles.cost, v: `$${cost.toLocaleString("en-US")}`, unit: "", note: p.tiles.costNote, tone: CYAN },
  ];
  return (
    <div
      style={{
        position: "sticky",
        top: 66,
        zIndex: 30,
        display: "grid",
        gap: 8,
        gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
        background: "var(--well-deep)",
        border: "1px solid var(--line)",
        borderRadius: 12,
        padding: 8,
        boxShadow: "0 10px 26px var(--shade)",
      }}
    >
      {tiles.map((t) => (
        <div key={t.l} className="panel-flat" style={{ padding: "9px 11px" }}>
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.07em", textTransform: "uppercase", color: "var(--muted)" }}>
            {t.l}
          </div>
          <div style={{ fontFamily: "var(--font-mono)", fontSize: 21, marginTop: 3, color: t.tone }}>
            <Roll value={t.v} />
            {t.unit && <span style={{ fontSize: 12.5, color: "var(--muted)" }}> {t.unit}</span>}
          </div>
          <div className="muted" style={{ fontSize: 12, marginTop: 3 }}>
            {t.note}
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * The lever the whole lab exists to show: the same bike, ridden four ways.
 *
 * A slider the reader has to move to discover this is a lesson nobody learns, because
 * they have to suspect the slider first. Here the spread is simply drawn, in the order
 * of effort, and the chosen one is lit.
 */
function EffortBars({ rows, chosen }: { rows: { id: string; miles: number }[]; chosen: string }) {
  const max = Math.max(6, ...rows.map((r) => r.miles));
  const w = 300;
  const left = 58;
  const barH = 17;
  const gap = 8;
  const top = 16;
  return (
    <svg
      viewBox={`0 0 320 ${top + rows.length * (barH + gap) + 26}`}
      role="img"
      aria-label={`${p.compareAriaBefore}${Math.round(rows[0].miles)}${p.compareAriaTail}${Math.round(rows[rows.length - 1].miles)}${p.compareAriaTail2}`}
    >
      {rows.map((r, i) => {
        const y = top + i * (barH + gap);
        const len = Math.max(2, (r.miles / max) * (w - left));
        const on = r.id === chosen;
        return (
          <g key={r.id}>
            <text x={left - 6} y={y + barH * 0.72} textAnchor="end" fill={on ? "var(--text)" : "var(--muted)"} fontSize="9" fontWeight={on ? 700 : 400}>
              {p.effortBar[r.id as keyof typeof p.effortBar]}
            </text>
            <rect x={left} y={y} width={w - left} height={barH} rx="4" fill="var(--well)" stroke={FRAME} strokeWidth="0.7" />
            <rect x={left} y={y} width={len} height={barH} rx="4" fill={on ? VOLT : "color-mix(in oklab, var(--volt) 34%, transparent)"} />
            <text x={left + len + 5} y={y + barH * 0.72} fill={on ? VOLT : INK} fontSize="9" fontFamily="var(--font-mono)">
              {Math.round(r.miles)}
            </text>
          </g>
        );
      })}
      <text x={left} y={top + rows.length * (barH + gap) + 14} fill={INK} fontSize="8" fontFamily="var(--font-mono)">
        {p.compareNote}
      </text>
    </svg>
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
    case "effort":
      return { lead: s.effortLead, body: s.effortBody, figures: `${s.effortFig} ${Math.round(n[0])}W` };
    case "rough":
      return { lead: s.roughLead, body: s.roughBody, figures: `${s.roughFig} ${n[1]} mph` };
  }
}

export function BuildLab() {
  const [motorId, setMotorId] = useLabField("build", "motorId", BUILD_DEFAULTS.motorId);
  const [controllerId, setControllerId] = useLabField("build", "controllerId", BUILD_DEFAULTS.controllerId);
  const [wheelId, setWheelId] = useLabField("build", "wheelId", BUILD_DEFAULTS.wheelId);
  const [frontWheelId, setFrontWheelId] = useLabField("build", "frontWheelId", BUILD_DEFAULTS.frontWheelId ?? "");
  const [suspId, setSuspId] = useLabField("build", "suspId", BUILD_DEFAULTS.suspId);
  const [sprocketId, setSprocketId] = useLabField("build", "sprocketId", BUILD_DEFAULTS.sprocketId ?? "");
  const [effortId, setEffortId] = useLabField("build", "effortId", BUILD_DEFAULTS.effortId);
  const [series, setSeries] = useLabField("build", "series", BUILD_DEFAULTS.series);
  const [ampHours, setAmpHours] = useLabField("build", "ampHours", BUILD_DEFAULTS.ampHours);
  const [cruiseMph, setCruiseMph] = useLabField("build", "cruiseMph", BUILD_DEFAULTS.cruiseMph);
  const [weightLb, setWeightLb] = useLabField("build", "weightLb", BUILD_DEFAULTS.weightLb);
  const [budgetUsd, setBudgetUsd] = useLabField("build", "budgetUsd", BUILD_DEFAULTS.budgetUsd);
  const [motorBrandFilter, setMotorBrandFilter] = useState("");
  const [controllerBrandFilter, setControllerBrandFilter] = useState("");

  // Fixed to dirt/emoto frame - no frame picker
  const frameId = "dirt";

  const plan = useMemo(
    () =>
      planBuild({
        motorId,
        controllerId,
        wheelId,
        frontWheelId: frontWheelId || null,
        frameId,
        suspId,
        sprocketId: sprocketId || null,
        effortId,
        series,
        ampHours,
        cruiseMph,
        weightLb,
        budgetUsd,
      }),
    [motorId, controllerId, wheelId, frontWheelId, suspId, sprocketId, effortId, series, ampHours, cruiseMph, weightLb, budgetUsd],
  );
  const rows = useMemo(
    () => effortRanges(plan.setup, plan.cruise.mph, plan.pack.usableWh),
    [plan.setup, plan.cruise.mph, plan.pack.usableWh],
  );

  const kit = plan.kit;
  const ctrl = plan.ctrl;
  const cr = plan.cruise;
  const over = plan.cost.overUsd;
  const e = buildEstimates;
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
    setSuspId(BUILD_DEFAULTS.suspId);
    setSprocketId(BUILD_DEFAULTS.sprocketId ?? "");
    setEffortId(BUILD_DEFAULTS.effortId);
    setSeries(BUILD_DEFAULTS.series);
    setAmpHours(BUILD_DEFAULTS.ampHours);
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
      suspId !== BUILD_DEFAULTS.suspId ||
      sprocketId !== (BUILD_DEFAULTS.sprocketId ?? "") ||
      effortId !== BUILD_DEFAULTS.effortId ||
      series !== BUILD_DEFAULTS.series ||
      ampHours !== BUILD_DEFAULTS.ampHours ||
      cruiseMph !== BUILD_DEFAULTS.cruiseMph ||
      weightLb !== BUILD_DEFAULTS.weightLb ||
      budgetUsd !== BUILD_DEFAULTS.budgetUsd
    );
  }, [motorId, controllerId, wheelId, frontWheelId, suspId, sprocketId, effortId, series, ampHours, cruiseMph, weightLb, budgetUsd]);

  const resultCardData = useMemo(() => {
    return [
      { label: "Top speed", value: plan.top.topMph.toFixed(1), unit: "mph" },
      { label: "Range", value: Math.round(cr.rangeMiles).toString(), unit: "mi" },
      { label: "Cruise", value: cr.mph.toFixed(0), unit: "mph" },
      { label: "Total cost", value: `$${Math.round(plan.cost.totalUsd)}` },
    ];
  }, [plan, cr]);

  return (
    <div className="panel" style={{ padding: 20, display: "grid", gap: 18 }}>
      <LabResultCard id="build" results={resultCardData} visible={touched} />
      <header style={{ display: "grid", gap: 6 }}>
        <div style={{ display: "flex", gap: 9, alignItems: "center", flexWrap: "wrap" }}>
          <h2 className="t-h3">{p.h2}</h2>
          <span className="chip" style={{ color: WARN, borderColor: `color-mix(in oklab, ${WARN} 45%, transparent)` }}>
            {p.chip}
          </span>
          <span className="t-meta">
            {p.asOfBefore}
            {buildEstimates.asOf}
          </span>
        </div>
        <p className="muted" style={{ margin: 0, fontSize: 14.6, lineHeight: 1.7, maxWidth: 700 }}>
          {rich(p.body)}
        </p>
      </header>

      <Headline range={cr.rangeMiles} top={plan.top.topMph} hours={cr.hours} cost={plan.cost.totalUsd} cruiseMph={cr.mph} />

      <div style={{ display: "grid", gap: 18, gridTemplateColumns: "repeat(auto-fit, minmax(288px, 1fr))", alignItems: "start" }}>
        <div style={{ display: "grid", gap: 18, minWidth: 0 }}>
          <div className="panel-flat" style={{ padding: 12, display: "grid", gap: 9, position: "sticky", top: 80, zIndex: 20 }}>
            <div style={{ fontSize: 12.5, fontWeight: 650, color: "var(--muted)" }}>{p.rigTitle}</div>
            <Scene
              animation="build-rig"
              bare
              maxWidth={430}
              label={p.rigLabel}
              rig={{
                body: plan.frame.body,
                tireDiameterIn: plan.wheel.tireDiameterIn,
                frontTireDiameterIn: plan.frontWheel?.tireDiameterIn,
                wattHours: plan.pack.wattHours,
                volts: plan.pack.volts,
                motorWatts: kit.watts,
                motorKind: kit.kind === "mid" ? "mid" : "hub",
                travelMm: plan.susp.travelMm,
                rearTravelMm: plan.susp.rearMm,
                rearShock: plan.frame.rearShock && plan.susp.rearMm > 0,
                controllerAmps: ctrl.batteryAmps,
                chainringTeeth: stockSprocket.front,
                sprocketTeeth: plan.sprocket?.teeth ?? stockSprocket.rear,
              }}
            />
            <RigLegend volts={plan.pack.volts} />
          </div>

          <Group title={p.groups.parts}>
            {/* Motor brand picker */}
            <Pick
              label={bp.motorLabel}
              items={[{ id: "", label: bp.all }, ...Array.from(new Set(motorKits.map((k) => k.brand))).map((x) => ({ id: x, label: x }))]}
              value={motorBrandFilter}
              onPick={setMotorBrandFilter}
              accent={VOLT}
              spec={brandCount(motorBrandFilter, motorKits.filter((k) => k.brand === motorBrandFilter).length, motorKits.length, bp.motors)}
              hint={brandHint(bp.motors)}
            />
            <Pick
              label={p.pickers.motor}
              items={motorKits.filter((k) => !motorBrandFilter || k.brand === motorBrandFilter).map((k) => ({ id: k.id, label: `${k.kind === "mid" ? "Mid drive" : "Hub"} · ${k.watts}W`, priceUsd: k.priceUsd, itemColor: powerColor(k.watts) }))}
              value={motorId}
              onPick={pickMotor}
              spec={`${kit.watts.toLocaleString("en-US")}W · ${kit.kv} kv · ${kit.addedWeightLb} lb · ${p.motorWoundBefore}${packOf(kit.sMin).size.volts}–${packOf(kit.sMax).size.volts}${p.motorWoundTail}`}
              note={kit.note}
              hint={p.kitHint}
            />
            {/* Controller brand picker */}
            <Pick
              label={bp.controllerLabel}
              items={[{ id: "", label: bp.all }, ...Array.from(new Set(controllers.map((c) => c.brand))).map((x) => ({ id: x, label: x }))]}
              value={controllerBrandFilter}
              onPick={setControllerBrandFilter}
              accent={BLUE}
              spec={brandCount(controllerBrandFilter, controllers.filter((c) => c.brand === controllerBrandFilter).length, controllers.length, bp.controllers)}
              hint={brandHint(bp.controllers)}
            />
            <Pick
              label={p.pickers.controller}
              items={controllers.filter((c) => !controllerBrandFilter || c.brand === controllerBrandFilter).map((c) => ({ id: c.id, label: `${c.brand} ${c.model}`, priceUsd: c.priceUsd, itemColor: powerColor(c.phaseAmps * c.voltMax, 15000) }))}
              value={controllerId}
              onPick={setControllerId}
              accent={BLUE}
              spec={`${p.ctrlBattBefore}${ctrl.batteryAmps}${p.ctrlBattMiddle}${ctrl.phaseAmps}${p.ctrlBattTail} · ${p.ctrlVoltBefore}${ctrl.voltMax}${p.ctrlVoltTail}${ctrl.limiterMph > 0 ? ` · ${p.kitLimiterBefore}${ctrl.limiterMph}${p.kitLimiterTail}` : ` · ${p.kitNoLimiter}`}${ctrl.app ? ` · ${p.ctrlApp}` : ""}`}
              note={ctrl.note}
              hint={p.ctrlHint}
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
                if (!Number.isNaN(n)) setSeries(n);
              }}
              accent={packTint(plan.pack.volts)}
              spec={`${Math.round(plan.pack.wattHours)}Wh · ${p.packUsableBefore}${Math.round(plan.pack.usableWh)}${p.packUsableTail} · ${plan.pack.weightLb.toFixed(1)} lb`}
              hint={p.seriesHint}
            />
            <Pick
              label={p.pickers.tire}
              items={wheelChoices.map((w) => ({ id: w.id, label: w.label, priceUsd: w.priceUsd }))}
              value={wheelId}
              onPick={setWheelId}
              accent={CYAN}
              spec={`${p.tireDiaBefore}${plan.wheel.tireDiameterIn}" · ${plan.wheel.widthIn}" ${p.tireWide}${p.tireCrrBefore}${plan.wheel.crr}`}
              note={plan.wheel.note}
              hint={p.wheelHint}
            />
            <Pick
              label="Front wheel"
              items={[{ id: "", label: "Same as rear" }, ...wheelChoices.map((w) => ({ id: w.id, label: w.label, priceUsd: w.priceUsd }))]}
              value={frontWheelId}
              onPick={setFrontWheelId}
              accent={CYAN}
              spec={plan.frontWheel ? `${plan.frontWheel.tireDiameterIn}" · ${plan.frontWheel.widthIn}" wide` : "Matches rear wheel"}
              note={plan.frontWheel?.note ?? "One wheel size front and rear - the common setup"}
              hint="E-motos often run a smaller front wheel for quicker steering"
            />
            <Pick
              label={p.pickers.suspension}
              items={suspensions.map((s) => ({ id: s.id, label: s.label, priceUsd: s.priceUsd }))}
              value={suspId}
              onPick={setSuspId}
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
                onPick={setSprocketId}
                accent={VOLT}
                spec={`${stockSprocket.front}T front / ${plan.sprocket?.teeth ?? stockSprocket.rear}T rear · ${p.gearRatioBefore}${plan.setup.ratio.toFixed(2)}:1`}
                note={plan.sprocket?.note ?? p.sprocketStockNote}
                hint={p.sprocketHint}
              />
            ) : (
              <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>{p.sprocketNoChain}</p>
            )}
          </Group>

          <Group title={p.groups.battery}>
            <Slider
              label={p.ahLabel}
              value={ampHours}
              min={4}
              max={60}
              step={0.4}
              digits={1}
              unit={p.ahUnit}
              onChange={setAmpHours}
              hint={p.ahHint}
              shown={`${ampHours.toFixed(1)} · ${Math.round(plan.pack.wattHours)}Wh (${p.whWord} ${Math.round(plan.pack.usableWh)}Wh)`}
            />
          </Group>

          <Group title={p.groups.ride}>
            <Chips
              items={effortChoices.map((el) => ({ id: el.id, label: el.label }))}
              value={effortId}
              onPick={setEffortId}
              label={p.effortLabel}
              hint={p.effortHint}
            />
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
              onChange={setWeightLb}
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
            <button type="button" className="btn btn-ghost" onClick={reset} style={{ padding: "10px 15px", fontSize: 13.5, justifySelf: "start" }}>
              {p.resetCta}
            </button>
          </Group>
        </div>

        <div style={{ display: "grid", gap: 14, minWidth: 0 }}>
          <div
            style={{
              border: `1px solid color-mix(in oklab, ${VOLT} 38%, transparent)`,
              background: `color-mix(in oklab, ${VOLT} 8%, transparent)`,
              borderRadius: 12,
              padding: "12px 14px",
              fontSize: 13.6,
              lineHeight: 1.6,
              color: "var(--volt-soft)",
            }}
          >
            {verdict}
          </div>

          {plan.issues.map((issue) => {
            const t = issueText(issue);
            const bad = issue.kind === "voltage" || issue.kind === "overvoltage" || issue.kind === "starved";
            const tone = bad ? DANGER : WARN;
            return (
              <div
                key={issue.kind}
                style={{
                  border: `1px solid color-mix(in oklab, ${tone} 38%, transparent)`,
                  background: `color-mix(in oklab, ${tone} 8%, transparent)`,
                  borderRadius: 12,
                  padding: "11px 13px",
                  display: "grid",
                  gap: 6,
                  fontSize: 13.4,
                  lineHeight: 1.6,
                  color: bad ? "var(--danger-soft)" : "var(--warn-soft)",
                }}
              >
                <span>
                  <b>{t.lead}</b>
                  {rich(t.body)}
                </span>
                <span style={{ fontFamily: "var(--font-mono)", fontSize: 12, opacity: 0.85 }}>{t.figures}</span>
              </div>
            );
          })}

          <div className="panel-flat" style={{ padding: 10 }}>
            <div style={{ fontSize: 12.5, fontWeight: 650, color: "var(--muted)", marginBottom: 6 }}>{p.compareTitle}</div>
            <EffortBars rows={rows} chosen={effortId} />
          </div>

          <div className="panel-flat" style={{ padding: "12px 14px", display: "grid", gap: 8 }}>
            <div style={{ fontSize: 12.5, fontWeight: 650, color: "var(--muted)" }}>{p.costTitle}</div>
            <dl style={{ margin: 0, display: "grid", gap: 7 }}>
              {plan.cost.lines.map((line) => (
                <div key={line.label} style={{ display: "flex", gap: 10, alignItems: "baseline", justifyContent: "space-between" }}>
                  <dt style={{ fontSize: 13.4, maxWidth: 210 }}>
                    {line.label}
                    <span className="muted" style={{ display: "block", fontSize: 11.8, lineHeight: 1.4 }}>
                      {line.note}
                    </span>
                  </dt>
                  <dd className="t-num" style={{ margin: 0, fontFamily: "var(--font-mono)", fontSize: 14 }}>
                    {p.dollarsUnit}
                    {line.usd.toLocaleString("en-US")}
                  </dd>
                </div>
              ))}
            </dl>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, borderTop: "1px solid var(--line)", paddingTop: 8 }}>
              <span style={{ fontSize: 13, fontWeight: 700 }}>{p.costTotal}</span>
              <span className="t-num" style={{ fontFamily: "var(--font-mono)", fontSize: 16, color: over > 0 ? WARN : VOLT }}>
                <Roll value={`${p.dollarsUnit}${plan.cost.totalUsd.toLocaleString("en-US")}`} />
              </span>
            </div>
            <p className="muted" style={{ margin: 0, fontSize: 12.8, lineHeight: 1.55 }}>
              {p.costBudgetBefore}
              {p.dollarsUnit}
              {plan.cost.budgetUsd.toLocaleString("en-US")} ·{" "}
              {Math.abs(over) < 25 ? p.costEven : over > 0 ? `${p.costOver}${p.dollarsUnit}${Math.abs(Math.round(over)).toLocaleString("en-US")}` : `${p.costUnder}${p.dollarsUnit}${Math.abs(Math.round(over)).toLocaleString("en-US")}`}
            </p>
          </div>

          <Tiles
            items={[
              { l: p.tiles.range, v: `${Math.round(cr.rangeMiles)} ${p.milesUnit}`, note: `${cr.whPerMile.toFixed(1)} ${p.whMiUnit}`, tone: VOLT },
              { l: p.wattsWord, v: `${Math.round(cr.packW)} W`, note: cr.riderW > 1 ? `${Math.round(cr.riderW)} ${p.wattsLegs}` : p.wattsAll },
              { l: p.ampsWord, v: `${cr.amps.toFixed(0)} A`, note: `${cr.sagV.toFixed(1)} ${p.ampsSag}`, tone: cr.amps > ctrl.batteryAmps * 0.85 ? WARN : "var(--text)" },
              { l: p.energyWord, v: `${Math.round(plan.pack.wattHours)} Wh`, note: `${Math.round(plan.pack.usableWh)} ${p.whWord}`, tone: BLUE },
            ]}
          />
        </div>
      </div>

      <div className="muted" style={{ margin: 0 }}>
        <p style={{ fontSize: 13, lineHeight: 1.65, margin: "0 0 5px" }}><b>{p.issues.footnoteLead}</b></p>
        <Prose text={p.issues.footnote} style={{ fontSize: 13, lineHeight: 1.65 }} />
      </div>
    </div>
  );
}
