import { useMemo } from "react";
import { useLabField } from "../../lib/customer";
import { copy } from "../../data/copy";
import { packOf, packSizes } from "../../data/packs";
import { rich } from "../ui/Rich";
import { Prose } from "../ui/Prose";
import { Roll } from "../ui/Roll";
import { LabResultCard } from "./LabConversion";

const FRAME = "var(--line-strong)";
const STRUCT = "var(--art-2)";
const VOLT = "var(--volt)";
const WARN = "var(--warn)";
const DANGER = "var(--danger)";

/**
 * Everything below is a *teaching* model, not a sizing calculator.
 *
 * The numbers are shaped to make the relationships true - sag rises with current
 * and resistance, heat rises with the square, a cutoff is a threshold rather than
 * a fuel gauge - while omitting cell chemistry curves, temperature dependence,
 * contact resistance, BMS thresholds and motor constants. It exists so a rider
 * can feel what the two current limits and the cutoff actually do before they
 * touch a settings screen. It must never be quoted as a reason to skip a fuse.
 */

/**
 * The requests are in *watts* because a hill does not know your voltage. The amps
 * fall out of the pack: the same 5,000W launch is 119A at 42V and 37A at 134V, which
 * is the actual reason a 120V build gets more work out of a smaller current.
 */
const LOADS = [
  { id: "flat", watts: 600 },
  { id: "hill", watts: 1250 },
  { id: "grade", watts: 1900 },
  { id: "moto", watts: 5000 },
  { id: "hyper", watts: 9000 },
] as const;

/**
 * The four resistances are *classes of build*, not a grade of health: 8 mΩ is what a
 * lot of parallel cells with short, thick leads measures, 30 mΩ a healthy commuter
 * pack, 250 mΩ a corroded connection or a lead that is too thin for the current.
 * Chosen so the sag lands where real packs go - a healthy commuter gives up a volt or
 * two at 30A, a bad connection at 200A gives up everything. Drop the damaged end and
 * the central lesson of the page ("the bike quits with charge left") stops being
 * reachable, which is exactly the state a rider needs to see.
 */
const PACKS = [
  { id: "tight", r: 0.008 },
  { id: "healthy", r: 0.03 },
  { id: "worn", r: 0.09 },
  { id: "damaged", r: 0.25 },
] as const;

/**
 * What a constant-power load draws from a pack that sags while delivering it:
 * V·I = W with V = vFull − I·r. Past the pack's maximum-power point there is no
 * current that answers the request at all, so the square root is clamped and the
 * model reports that as `starved` instead of inventing a number.
 */
function currentFor(watts: number, vFull: number, r: number) {
  const disc = vFull * vFull - 4 * watts * r;
  if (disc <= 0) return { amps: vFull / (2 * r), starved: true };
  return { amps: (vFull - Math.sqrt(disc)) / (2 * r), starved: false };
}

/**
 * Bike presets: typical configurations for common bikes. Each preset sets the
 * series count, battery limit, phase limit, cutoff, load and pack health to
 * values that match what that bike typically ships with or what riders commonly
 * set. The rider can adjust any value after picking a preset.
 */
const PRESETS = [
  { id: "surron", series: 13, battLimit: 25, phaseLimit: 80, cutoff: 3.0, loadId: "hill" as const, packId: "healthy" as const },
  { id: "talaria", series: 14, battLimit: 30, phaseLimit: 100, cutoff: 3.0, loadId: "hill" as const, packId: "healthy" as const },
  { id: "commuter48", series: 13, battLimit: 15, phaseLimit: 30, cutoff: 3.1, loadId: "flat" as const, packId: "healthy" as const },
  { id: "commuter52", series: 14, battLimit: 18, phaseLimit: 35, cutoff: 3.1, loadId: "flat" as const, packId: "healthy" as const },
  { id: "custom72", series: 20, battLimit: 40, phaseLimit: 120, cutoff: 3.0, loadId: "grade" as const, packId: "worn" as const },
] as const;

export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  digits,
  unit,
  onChange,
  hint,
  accent = VOLT,
  shown,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  /** Decimal places shown; defaults to whatever the step needs. */
  digits?: number;
  unit: string;
  onChange: (v: number) => void;
  hint?: string;
  accent?: string;
  /**
   * What to print instead of the raw value, for a control whose number is an
   * index into a list the reader never sees.
   */
  shown?: string;
}) {
  const dec = digits ?? (step < 1 ? 1 : 0);
  /* Thousands separators, because a money slider that prints "14000 $" reads like a
     part number; currency goes before the figure, every other unit trails it. */
  const shownText =
    shown ??
    value.toLocaleString("en-US", { maximumFractionDigits: dec, minimumFractionDigits: dec });
  const money = unit.startsWith("$");
  return (
    <label style={{ display: "grid", gap: 5 }}>
      <span style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "baseline" }}>
        <span style={{ fontSize: 13, fontWeight: 650, letterSpacing: "0.02em" }}>{label}</span>
        <span style={{ fontFamily: "var(--font-mono)", fontSize: 15, color: accent }}>
          {money && <span style={{ fontSize: 11.5, color: "var(--muted)" }}>{unit}</span>}
          <Roll value={shownText} />
          {!money && <span style={{ fontSize: 11.5, color: "var(--muted)" }}> {unit}</span>}
        </span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ width: "100%", accentColor: accent, cursor: "pointer" }}
        aria-label={`${label}, ${money ? `${unit}${shownText}` : `${shownText} ${unit}`}`}
      />
      {hint && (
        <span className="muted" style={{ fontSize: 12.8, lineHeight: 1.5 }}>
          {hint}
        </span>
      )}
    </label>
  );
}

export function Tiles({ items }: { items: { l: string; v: string; tone?: string; note?: string }[] }) {
  return (
    <div style={{ display: "grid", gap: 8, gridTemplateColumns: "repeat(auto-fit, minmax(128px, 1fr))" }}>
      {items.map((t) => (
        <div key={t.l} className="panel-flat" style={{ padding: "10px 12px" }}>
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.07em", textTransform: "uppercase", color: "var(--muted)" }}>
            {t.l}
          </div>
          <div style={{ fontFamily: "var(--font-mono)", fontSize: 18, marginTop: 3, color: t.tone ?? "var(--text)" }}>
            <Roll value={t.v} />
          </div>
          {t.note && (
            <div className="muted" style={{ fontSize: 12, marginTop: 3, lineHeight: 1.45 }}>
              {t.note}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/**
 * One drawing, three truths: the pack sags under the current the battery limit
 * allows, the cutoff is a horizontal line the sag can cross, and the phase limit
 * is a completely separate ceiling that never touches the pack at all.
 */
function Chart({
  vFull,
  sag,
  cutoff,
  battLimit,
  phaseLimit,
  demand,
  trips,
  starved,
}: {
  vFull: number;
  sag: number;
  cutoff: number;
  battLimit: number;
  phaseLimit: number;
  demand: number;
  trips: boolean;
  starved: boolean;
}) {
  const panel = copy.labs.limits.panel;
  const x0 = 46;
  const x1 = 300;
  const yTop = 26;
  const yBot = 148;
  const vMax = Math.max(vFull, cutoff) * 1.04;
  const vMin = Math.min(cutoff, sag) * 0.9;
  const vy = (v: number) => yBot - ((v - vMin) / (vMax - vMin || 1)) * (yBot - yTop);

  /**
   * The two ceilings share one amp scale that grows with the setup being modeled, so
   * a 40A commuter and a 300A drive both fill the bars. The scale is printed under them
   * - without it a half-full bar would mean two different things on two different days.
   */
  const aMax = Math.max(60, battLimit, phaseLimit, demand) * 1.06;
  const aw = (a: number) => Math.min(120, (a / aMax) * 120);

  // Where along the ride the sag reaches its worst - drawn as the load arriving.
  const drawnSag = Math.min(sag, vFull);

  /**
   * These three labels sit on top of the lines they measure, and a 2% sag is only a
   * few units of gap, so the trace runs straight through the text. The halo is kept
   * thin on purpose: past roughly 15% of the font size it closes the word spaces.
   */
  const halo = { stroke: "var(--well)", strokeWidth: 1.2, paintOrder: "stroke" as const };

  return (
    <svg viewBox="0 0 320 212" role="img" aria-label={panel.chartAria}>
      <rect x={x0 - 12} y={yTop - 10} width={x1 - x0 + 24} height={yBot - yTop + 26} rx={8} fill="var(--well)" stroke={FRAME} />

      {/* cutoff */}
      <line x1={x0 - 8} y1={vy(cutoff)} x2={x1 + 8} y2={vy(cutoff)} stroke={DANGER} strokeWidth="2" />
      <text x={x0 - 6} y={vy(cutoff) - 5} fill={DANGER} fontSize="8" fontFamily="var(--font-mono)" {...halo}>
                {`${panel.chartCutoff} ${cutoff.toFixed(1)}V`}
      </text>

      {/* the ride: rests, load arrives, sags, load leaves */}
      <path
        d={`M${x0} ${vy(vFull)} C${x0 + 30} ${vy(vFull)} ${x0 + 44} ${vy(drawnSag)} ${x0 + 96} ${vy(drawnSag)} L${x1 - 46} ${vy(drawnSag)} C${x1 - 24} ${vy(drawnSag)} ${x1 - 14} ${vy(vFull)} ${x1} ${vy(vFull)}`}
        fill="none"
        stroke={trips ? DANGER : VOLT}
        strokeWidth="2.5"
        className="vw-dash"
      />

      {/* the sag depth, measured - kept above the resting line so a shallow sag
          still has somewhere to put its label */}
      <line x1={x0 + 130} y1={vy(vFull)} x2={x0 + 130} y2={vy(drawnSag)} stroke={WARN} strokeWidth="1.2" strokeDasharray="2 2" />
      <text x={x0 + 136} y={vy(vFull) - 5} fill={WARN} fontSize="8" fontFamily="var(--font-mono)" {...halo}>
        {`−${(vFull - drawnSag).toFixed(1)}V`}
      </text>

      {trips && (
        <g className="vw-pulse">
          {/* sag sits *below* cutoff, so its y is further down the chart: height
              must be measured downward from the cutoff line, not upward. */}
          <rect x={x0 + 96} y={vy(cutoff)} width={x1 - 46 - (x0 + 96)} height={Math.max(0, vy(sag) - vy(cutoff))} fill={DANGER} opacity="0.14" />
          <text x={(x0 + x1) / 2} y={vy(cutoff) + 14} textAnchor="middle" fill={DANGER} fontSize="8.5" fontFamily="var(--font-mono)" {...halo}>
            {panel.chartStops}
          </text>
        </g>
      )}

      {/* the two ceilings, on their own scale, so they can't be confused with volts */}
      <g transform="translate(0 160)">
        <text x={x0 - 12} y="10" fill="var(--art-3)" fontSize="7.5" fontFamily="var(--font-mono)">
          {panel.chartBattery}
        </text>
        <rect x={x0 + 56} y="3" width={120} height="9" rx="4" fill="var(--panel-2)" />
        <rect x={x0 + 56} y="3" width={aw(demand)} height="9" rx="4" fill={battLimit < demand ? DANGER : VOLT} />
        <rect x={x0 + 56 + aw(battLimit)} y="0" width="2" height="15" fill={battLimit < demand ? DANGER : STRUCT} />
        <text x={x0 + 182} y="11" fill="var(--art-3)" fontSize="7" fontFamily="var(--font-mono)">
                    {`${battLimit}${panel.chartCapMiddle}${demand.toFixed(0)}${panel.chartCapTail}`}
        </text>

        <text x={x0 - 6} y="26" fill="var(--art-3)" fontSize="7.5" fontFamily="var(--font-mono)">
          {panel.chartPhase}
        </text>
        <rect x={x0 + 56} y="19" width={120} height="9" rx="4" fill="var(--panel-2)" />
        <rect x={x0 + 56} y="19" width={aw(phaseLimit)} height="9" rx="4" fill="var(--rose)" opacity="0.85" />
        <text x={x0 + 182} y="27" fill="var(--art-3)" fontSize="7" fontFamily="var(--font-mono)">
          {`${phaseLimit}${panel.chartTorqueTail}`}
        </text>
        <text x={x0 + 56} y="45" fill="var(--art-3)" fontSize="6.5" fontFamily="var(--font-mono)">
          {starved ? `${panel.chartBarsLead}${aMax.toFixed(0)}${panel.chartStarvedTail}` : `${panel.chartBarsLead}${aMax.toFixed(0)}${panel.chartBarsTail}`}
        </text>
      </g>
    </svg>
  );
}

export function LimitLab() {
  const panel = copy.labs.limits.panel;
  const labName = copy.labs.items.limits.name;
  const [mode, setMode] = useLabField<"beginner" | "advanced">("limits", "mode", "beginner");
  const [series, setSeries] = useLabField("limits", "series", 13);
  const [battLimit, setBattLimit] = useLabField("limits", "battLimit", 15);
  const [phaseLimit, setPhaseLimit] = useLabField("limits", "phaseLimit", 28);
  const [cutoffPerCell, setCutoffPerCell] = useLabField("limits", "cutoffPerCell", 3.1);
  const [loadId, setLoadId] = useLabField<(typeof LOADS)[number]["id"]>("limits", "loadId", "grade");
  const [packId, setPackId] = useLabField<(typeof PACKS)[number]["id"]>("limits", "packId", "worn");
  const [presetId, setPresetId] = useLabField<string | null>("limits", "presetId", null);

  /** Apply a preset: set all the parameters at once. */
  const applyPreset = (id: string) => {
    const preset = PRESETS.find((p) => p.id === id);
    if (!preset) return;
    setSeries(preset.series);
    setBattLimit(preset.battLimit);
    setPhaseLimit(preset.phaseLimit);
    setCutoffPerCell(preset.cutoff);
    setLoadId(preset.loadId);
    setPackId(preset.packId);
    setPresetId(id);
  };

  /** A saved bike can outlive a rename, so a stale id falls back rather than crashing the lab. */
  const load = LOADS.find((l) => l.id === loadId) ?? LOADS[1];
  const pack = PACKS.find((p) => p.id === packId) ?? PACKS[1];
  /** The listed pack size nearest what's stored - the slider moves through these, not through every cell count. */
  const size = packOf(series);

  const m = useMemo(() => {
    const vFull = series * 4.2;
    const cutoff = series * cutoffPerCell;
    const need = currentFor(load.watts, vFull, pack.r);
    const drawn = Math.min(battLimit, need.amps);
    const capped = battLimit < need.amps;
    const sag = vFull - drawn * pack.r;
    const trips = sag < cutoff;
    const packWatts = drawn * drawn * pack.r;
    return {
      vFull,
      cutoff,
      needA: need.amps,
      starved: need.starved,
      drawn,
      capped,
      sag,
      trips,
      margin: sag - cutoff,
      packWatts,
      /** Share of what you asked for that turns into heat inside the battery. */
      lossShare: vFull > 0 ? (drawn * pack.r) / vFull : 0,
      /** What the battery limit allows in total - plain volts × amps, nothing invented. */
      ceilingWatts: vFull * battLimit,
      /** Relative, deliberately unitless - it's a bar that moves, not a torque claim. */
      pull: (phaseLimit - 5) / (300 - 5),
      /** Same trick as pull: what the cap does to usable energy, not a range claim. */
      usable: trips ? 0.35 : capped ? 0.72 : 0.9,
    };
  }, [series, battLimit, phaseLimit, cutoffPerCell, load, pack]);

  const touched = useMemo(() => {
    return (
      series !== 13 ||
      battLimit !== 15 ||
      phaseLimit !== 28 ||
      cutoffPerCell !== 3.1 ||
      loadId !== "grade" ||
      packId !== "worn"
    );
  }, [series, battLimit, phaseLimit, cutoffPerCell, loadId, packId]);

  const resultCardData = useMemo(() => {
    return [
      { label: "Pack voltage", value: m.vFull.toFixed(1), unit: "V" },
      { label: "Current draw", value: m.drawn.toFixed(1), unit: "A" },
      { label: "Voltage sag", value: (m.vFull - m.sag).toFixed(1), unit: "V" },
      { label: "Power loss", value: Math.round(m.packWatts).toString(), unit: "W" },
    ];
  }, [m]);

  /** One-line verdict: what charge level the bike reaches before the cutoff trips. */
  const verdict = useMemo(() => {
    if (m.starved) return panel.verdictStarved;
    const vFull = m.vFull;
    const cutoff = m.cutoff;
    // Approximate charge level where sag reaches cutoff
    // As battery drains, voltage drops, sag increases, eventually trips cutoff
    const percentAtCutoff = Math.max(0, Math.min(100, Math.round((cutoff / vFull) * 100)));
    if (m.trips) {
      return panel.verdictTripped.replace("{percent}", String(percentAtCutoff));
    }
    return panel.verdictOk.replace("{percent}", String(percentAtCutoff));
  }, [m, panel]);

  return (
    <div className="panel" style={{ padding: 20, display: "grid", gap: 18 }}>
      <LabResultCard id="limits" results={resultCardData} visible={touched} />
      <header style={{ display: "grid", gap: 6 }}>
        <div style={{ display: "flex", gap: 9, alignItems: "center", flexWrap: "wrap" }}>
          <h2 className="t-h3">{labName}</h2>
          <span className="chip" style={{ color: WARN, borderColor: `color-mix(in oklab, ${WARN} 45%, transparent)` }}>
            {panel.chip}
          </span>
        </div>
        <p className="muted" style={{ margin: 0, fontSize: 14.6, lineHeight: 1.7, maxWidth: 660 }}>
          {rich(panel.body)}
        </p>
      </header>

      {/* Bike presets: quick-start from a common configuration */}
      <div style={{ display: "grid", gap: 8 }}>
        <div style={{ display: "flex", gap: 10, alignItems: "baseline", flexWrap: "wrap" }}>
          <span style={{ fontSize: 13, fontWeight: 600, color: "var(--muted)" }}>{panel.presetsLabel}:</span>
          <span className="muted" style={{ fontSize: 12.5 }}>{panel.presetsNote}</span>
        </div>
        <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p.id)}
              className="btn"
              style={{
                padding: "8px 12px",
                fontSize: 13,
                background: presetId === p.id ? "var(--raise)" : "var(--panel)",
                borderColor: presetId === p.id ? `color-mix(in oklab, ${VOLT} 55%, transparent)` : "var(--line)",
                color: "var(--text)",
              }}
            >
              {panel.presets[p.id as keyof typeof panel.presets]}
            </button>
          ))}
        </div>
      </div>

      {/* One-line verdict: what the bike will do under these settings */}
      <div
        className="panel-flat"
        style={{
          padding: "12px 16px",
          background: m.trips ? "color-mix(in oklab, var(--danger) 12%, var(--panel))" : "color-mix(in oklab, var(--volt) 8%, var(--panel))",
          borderLeft: `3px solid ${m.trips ? DANGER : VOLT}`,
          fontSize: 14.5,
          fontWeight: 600,
          lineHeight: 1.5,
        }}
      >
        {verdict}
      </div>

      {/* Trust signal: what the model leaves out */}
      <details style={{ fontSize: 13, lineHeight: 1.65 }}>
        <summary style={{ cursor: "pointer", fontWeight: 600, color: "var(--muted)", marginBottom: 8 }}>
          {panel.footnoteLead}
        </summary>
        <Prose text={panel.footnote} style={{ fontSize: 13, lineHeight: 1.65, marginTop: 8 }} />
      </details>

      {/* Mode toggle: beginner vs advanced */}
      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: "var(--muted)" }}>Mode:</span>
        <button
          type="button"
          onClick={() => setMode("beginner")}
          className="btn"
          style={{
            padding: "6px 12px",
            fontSize: 12.5,
            background: mode === "beginner" ? "var(--raise)" : "var(--panel)",
            borderColor: mode === "beginner" ? `color-mix(in oklab, ${VOLT} 55%, transparent)` : "var(--line)",
            color: "var(--text)",
          }}
        >
          Beginner
        </button>
        <button
          type="button"
          onClick={() => setMode("advanced")}
          className="btn"
          style={{
            padding: "6px 12px",
            fontSize: 12.5,
            background: mode === "advanced" ? "var(--raise)" : "var(--panel)",
            borderColor: mode === "advanced" ? `color-mix(in oklab, ${VOLT} 55%, transparent)` : "var(--line)",
            color: "var(--text)",
          }}
        >
          Advanced
        </button>
      </div>

      <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(268px, 1fr))", alignItems: "start" }}>
        <div style={{ display: "grid", gap: 14 }}>
          <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
            {LOADS.map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => setLoadId(l.id)}
                className="btn"
                style={{
                  padding: "8px 12px",
                  fontSize: 13,
                  background: l.id === loadId ? "var(--raise)" : "var(--panel)",
                  borderColor: l.id === loadId ? `color-mix(in oklab, ${VOLT} 55%, transparent)` : "var(--line)",
                  color: "var(--text)",
                }}
              >
                {panel.loads[l.id as keyof typeof panel.loads]}
                <span className="muted" style={{ fontFamily: "var(--font-mono)", fontSize: 11.5, marginLeft: 6 }}>
                  {l.watts}W
                </span>
              </button>
            ))}
          </div>
          {mode === "advanced" && (
            <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
              {PACKS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPackId(p.id)}
                  className="btn"
                  style={{
                    padding: "8px 12px",
                    fontSize: 13,
                    background: p.id === packId ? "var(--raise)" : "var(--panel)",
                    borderColor: p.id === packId ? `color-mix(in oklab, ${WARN} 55%, transparent)` : "var(--line)",
                    color: "var(--text)",
                  }}
                >
                  {panel.packs[p.id as keyof typeof panel.packs]}
                  <span className="muted" style={{ fontFamily: "var(--font-mono)", fontSize: 11.5, marginLeft: 6 }}>
                    {(p.r * 1000).toFixed(0)} mΩ
                  </span>
                </button>
              ))}
            </div>
          )}

          {mode === "advanced" && (
            <Slider
              label={panel.sizeLabel}
              value={size.index}
              min={0}
              max={packSizes.length - 1}
              shown={`${size.size.series}S`}
              unit={`· ${size.size.volts}V`}
              onChange={(i) => setSeries(packSizes[i].series)}
              hint={panel.sizeHint}
            />
          )}
          <Slider
            label={panel.battLabel}
            value={battLimit}
            min={5}
            max={200}
            unit="A"
            accent={VOLT}
            onChange={setBattLimit}
            hint={panel.battHint}
          />
          {mode === "advanced" && (
            <Slider
              label={panel.phaseLabel}
              value={phaseLimit}
              min={5}
              max={300}
              step={5}
              unit="A"
              accent="var(--rose)"
              onChange={setPhaseLimit}
              hint={panel.phaseHint}
            />
          )}
          {mode === "advanced" && (
            <Slider
              label={panel.cutoffLabel}
              value={cutoffPerCell}
              min={2.6}
              max={3.6}
              step={0.05}
              unit={`V · ${m.cutoff.toFixed(1)}${panel.cutoffUnitTail}`}
              accent={DANGER}
              onChange={setCutoffPerCell}
              hint={panel.cutoffHint}
            />
          )}
        </div>

        <div style={{ display: "grid", gap: 12, minWidth: 0 }}>
          <div className="panel-flat" style={{ padding: 10 }}>
            <Chart
              vFull={m.vFull}
              sag={m.sag}
              cutoff={m.cutoff}
              battLimit={battLimit}
              phaseLimit={phaseLimit}
              demand={m.needA}
              trips={m.trips}
              starved={m.starved}
            />
          </div>

          <Tiles
            items={[
              {
                l: panel.cutoffWord,
                v: m.trips ? panel.cutoffTripped : `${m.margin.toFixed(1)}V`,
                tone: m.trips ? DANGER : m.margin < m.vFull * 0.04 ? WARN : VOLT,
                note: m.trips ? panel.cutoffAssist : panel.cutoffSpare,
              },
              {
                l: panel.lostWord,
                v: `${Math.round(m.lossShare * 100)}%`,
                tone: m.lossShare > 0.12 ? DANGER : m.lossShare > 0.04 ? WARN : VOLT,
                note: `${m.packWatts.toFixed(0)}${panel.lostNoteTail}`,
              },
              {
                l: panel.ceilingWord,
                v: `${m.ceilingWatts.toFixed(0)}W`,
                tone: m.ceilingWatts < load.watts ? (m.ceilingWatts < load.watts * 0.6 ? DANGER : WARN) : VOLT,
                note: `${panel.ceilingNoteBefore}${battLimit}${panel.ceilingNoteMiddle}${load.watts}${panel.ceilingNoteAfter}`,
              },
              { l: panel.pullWord, v: m.pull > 0.55 ? panel.pullViolent : m.pull > 0.2 ? panel.pullStrong : panel.pullGentle, tone: m.pull > 0.55 ? DANGER : m.pull > 0.2 ? VOLT : undefined, note: panel.pullNote },
              { l: panel.usableWord, v: `${Math.round(m.usable * 100)}%`, tone: m.usable > 0.8 ? VOLT : m.usable > 0.6 ? WARN : DANGER, note: m.trips ? panel.usableLocked : panel.usableNote },
            ]}
          />

          <div
            style={{
              border: `1px solid color-mix(in oklab, ${m.trips ? DANGER : m.capped ? WARN : VOLT} 38%, transparent)`,
              background: `color-mix(in oklab, ${m.trips ? DANGER : m.capped ? WARN : VOLT} 8%, transparent)`,
              borderRadius: 12,
              padding: "12px 14px",
              fontSize: 13.6,
              lineHeight: 1.6,
              color: m.trips ? "var(--danger-soft)" : m.capped ? "var(--warn-soft)" : "var(--volt-soft)",
            }}
          >
            <b>{m.trips ? panel.tripsLead : m.capped ? panel.cappedLead : panel.okLead}</b>
            {m.trips
              ? `${load.watts}${panel.tripsF1}${m.vFull.toFixed(0)}${panel.tripsF2}${m.needA.toFixed(0)}${panel.tripsF3}${m.drawn.toFixed(0)}${panel.tripsF4}${(m.vFull - m.sag).toFixed(1)}${panel.tripsF5}${m.sag.toFixed(1)}${panel.tripsF6}${m.cutoff.toFixed(1)}${panel.tripsF7}${m.vFull.toFixed(1)}${panel.tripsF8}${
                  m.starved
                    ? ` ${panel.starvedF1}${(pack.r * 1000).toFixed(0)} ${panel.starvedF2}${load.watts}${panel.starvedF3}${m.vFull.toFixed(0)}${panel.starvedF4}${m.needA.toFixed(0)}${panel.starvedF5}`
                    : ` ${panel.tripsAlt}`
                }`
              : m.capped
                ? `${load.watts}${panel.cappedF1}${series}${panel.cappedF2}${m.needA.toFixed(0)}${panel.cappedF3}${battLimit}${panel.cappedF4}`
                : `${panel.okF1}${m.sag.toFixed(1)}${panel.okF2}${m.cutoff.toFixed(1)}${panel.okF3}${m.needA.toFixed(0)}${panel.okF4}`}
          </div>
        </div>
      </div>
    </div>
  );
}
