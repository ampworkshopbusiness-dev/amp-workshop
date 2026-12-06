import { useMemo, type ReactNode } from "react";
import { buildSeries, effortChoices, motorKits, wheelChoices, buildEstimates } from "../../data/builds";
import { copy } from "../../data/copy";
import { useLabField } from "../../lib/customer";
import { packOf } from "../../data/packs";
import { effortRanges, planBuild, BUILD_DEFAULTS } from "../../lib/buildModel";
import { Slider, Tiles } from "./LimitLab";
import { rich } from "../ui/Rich";
import { Roll } from "../ui/Roll";

const VOLT = "var(--volt)";
const WARN = "var(--warn)";
const DANGER = "var(--danger)";
const BLUE = "var(--info)";
const CYAN = "var(--cyan)";
const FRAME = "var(--line-strong)";
const INK = "var(--art-3)";

const p = copy.labs.build.panel;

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

/** A pick row. Buttons, not a `<select>`: on a phone this is the primary input. */
function Chips({
  items,
  value,
  onPick,
  hint,
  accent = VOLT,
}: {
  items: { id: string; label: string; sub?: string }[];
  value: string;
  onPick: (id: string) => void;
  hint?: string;
  accent?: string;
}) {
  return (
    <div style={{ display: "grid", gap: 6 }}>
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
              {item.sub && (
                <span style={{ display: "block", fontSize: 11.5, color: "var(--muted)", fontFamily: "var(--font-mono)" }}>
                  {item.sub}
                </span>
              )}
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

export function BuildLab() {
  const [motorId, setMotorId] = useLabField("build", "motorId", BUILD_DEFAULTS.motorId);
  const [wheelId, setWheelId] = useLabField("build", "wheelId", BUILD_DEFAULTS.wheelId);
  const [effortId, setEffortId] = useLabField("build", "effortId", BUILD_DEFAULTS.effortId);
  const [series, setSeries] = useLabField("build", "series", BUILD_DEFAULTS.series);
  const [ampHours, setAmpHours] = useLabField("build", "ampHours", BUILD_DEFAULTS.ampHours);
  const [cruiseMph, setCruiseMph] = useLabField("build", "cruiseMph", BUILD_DEFAULTS.cruiseMph);
  const [weightLb, setWeightLb] = useLabField("build", "weightLb", BUILD_DEFAULTS.weightLb);
  const [budgetUsd, setBudgetUsd] = useLabField("build", "budgetUsd", BUILD_DEFAULTS.budgetUsd);

  const plan = useMemo(
    () => planBuild({ motorId, wheelId, effortId, series, ampHours, cruiseMph, weightLb, budgetUsd }),
    [motorId, wheelId, effortId, series, ampHours, cruiseMph, weightLb, budgetUsd],
  );
  const rows = useMemo(
    () => effortRanges(plan.setup, plan.cruise.mph, plan.pack.usableWh),
    [plan.setup, plan.cruise.mph, plan.pack.usableWh],
  );

  const kit = plan.kit;
  const cr = plan.cruise;
  const over = plan.cost.overUsd;
  const seriesIndex = Math.max(0, buildSeries.findIndex((s) => s >= series));
  const chosen = buildSeries[seriesIndex] ?? series;

  const reset = () => {
    setMotorId(BUILD_DEFAULTS.motorId);
    setWheelId(BUILD_DEFAULTS.wheelId);
    setEffortId(BUILD_DEFAULTS.effortId);
    setSeries(BUILD_DEFAULTS.series);
    setAmpHours(BUILD_DEFAULTS.ampHours);
    setCruiseMph(BUILD_DEFAULTS.cruiseMph);
    setWeightLb(BUILD_DEFAULTS.weightLb);
    setBudgetUsd(BUILD_DEFAULTS.budgetUsd);
  };

  /** The one sentence that says what the page is for, built out of editable fragments. */
  const reason =
    plan.top.limitReason === "limiter"
      ? `${p.reasonLimiterBefore}${plan.kit.limiterMph}${p.reasonLimiterTail}`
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

  return (
    <div className="panel" style={{ padding: 20, display: "grid", gap: 18 }}>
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
          <Group title={p.groups.kit}>
            <Chips
              items={motorKits.map((k) => ({
                id: k.id,
                label: `${k.brand} ${k.model}`,
                sub: `$${k.priceUsd}`,
              }))}
              value={motorId}
              onPick={setMotorId}
              hint={p.kitHint}
            />
            <div className="panel-flat" style={{ padding: "10px 12px", display: "grid", gap: 5 }}>
              <span style={{ fontSize: 13, lineHeight: 1.55, color: "var(--muted-2)" }}>{rich(kit.note)}</span>
              <span style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--muted)" }}>
                {p.kitLimitBefore}
                {kit.batteryAmps}
                {p.kitLimitMiddle}
                {kit.phaseAmps}
                {p.kitLimitAfter} · {p.kitVoltageBefore}
                {packOf(kit.sMin).size.volts}
                {p.kitVoltageMiddle}
                {packOf(kit.sMax).size.volts}
                {p.kitVoltageTail}
                {kit.limiterMph > 0 ? `${p.kitLimiterBefore}${kit.limiterMph}${p.kitLimiterTail}` : ` · ${p.kitNoLimiter}`}
              </span>
            </div>
          </Group>

          <Group title={p.groups.rolling}>
            <Chips
              items={wheelChoices.map((w) => ({ id: w.id, label: w.label, sub: `$${w.priceUsd}` }))}
              value={wheelId}
              onPick={setWheelId}
              accent={CYAN}
              hint={p.wheelHint}
            />
            <Chips
              items={buildSeries.map((s) => ({ id: String(s), label: `${packOf(s).size.volts}V`, sub: `${s}S` }))}
              value={String(chosen)}
              onPick={(id) => setSeries(Number(id))}
              accent={BLUE}
              hint={p.seriesHint}
            />
            <Slider
              label={p.ahLabel}
              value={ampHours}
              min={4}
              max={30}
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
              items={effortChoices.map((e) => ({ id: e.id, label: e.label }))}
              value={effortId}
              onPick={setEffortId}
              hint={p.effortHint}
            />
            <Slider
              label={p.cruiseLabel}
              value={cruiseMph}
              min={8}
              max={45}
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
              hint={p.weightHint}
            />
          </Group>

          <Group title={p.groups.money}>
            <Slider
              label={p.budgetLabel}
              value={budgetUsd}
              min={600}
              max={6000}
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
            const s = p.issues;
            const bad = issue.kind === "voltage" || issue.kind === "starved";
            const tone = bad ? DANGER : WARN;
            const lead = issue.kind === "voltage" ? s.voltageLead : issue.kind === "starved" ? s.starvedLead : issue.kind === "clamped" ? s.clampedLead : s.effortLead;
            const body = issue.kind === "voltage" ? s.voltageBody : issue.kind === "starved" ? s.starvedBody : issue.kind === "clamped" ? s.clampedBody : s.effortBody;
            const figures =
              issue.kind === "voltage"
                ? `${s.voltageFig} ${issue.numbers[0]}–${issue.numbers[1]}V · ${s.voltageFig2} ${issue.numbers[2]}V`
                : issue.kind === "starved"
                  ? `${s.starvedFig} ${Math.round(issue.numbers[0])}A · ${s.starvedFig2} ${Math.round(issue.numbers[1])}A`
                  : issue.kind === "clamped"
                    ? `${s.clampedFig} ${Math.round(issue.numbers[0])} mph · ${s.clampedFig2} ${issue.numbers[1].toFixed(1)} mph`
                    : `${s.effortFig} ${Math.round(issue.numbers[0])}W`;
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
                  <b>{lead}</b>
                  {rich(body)}
                </span>
                <span style={{ fontFamily: "var(--font-mono)", fontSize: 12, opacity: 0.85 }}>{figures}</span>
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
              { l: p.ampsWord, v: `${cr.amps.toFixed(0)} A`, note: `${cr.sagV.toFixed(1)} ${p.ampsSag}`, tone: cr.starved ? DANGER : cr.amps > kit.batteryAmps * 0.85 ? WARN : "var(--text)" },
              { l: p.energyWord, v: `${Math.round(plan.pack.wattHours)} Wh`, note: `${Math.round(plan.pack.usableWh)} ${p.whWord}`, tone: BLUE },
            ]}
          />
        </div>
      </div>

      <p className="muted" style={{ fontSize: 13, lineHeight: 1.65, margin: 0 }}>
        <b>{p.issues.footnoteLead}</b>
        {rich(p.issues.footnote)}
      </p>
    </div>
  );
}
