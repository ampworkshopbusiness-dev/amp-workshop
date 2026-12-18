import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { useLabField } from "../../lib/customer";
import { simulate, SETUP_LIMITS, type SpeedResult, type SpeedSetup } from "../../lib/speedModel";
import { packResistance } from "../../lib/buildModel";
import { batteryPacks } from "../../data/builds";
import { copy } from "../../data/copy";
import { rich } from "../ui/Rich";
import { Roll } from "../ui/Roll";
import { LabResultCard } from "./LabConversion";
import { ThrottleSticker } from "./ThrottleSticker";
import { EMoto3D } from "../labs/EMoto3D";
import { usePrefs } from "../../lib/usePrefs";
import { PartSelect, brandCount, packOption } from "./PartSelect";

const bp = copy.labs.brandPick;

const VOLT = "var(--volt)";
const WARN = "var(--warn)";
const DANGER = "var(--danger)";
const PINK = "var(--rose)";
const BLUE = "var(--info)";
const FRAME = "var(--line-strong)";
const INK = "var(--art-3)";

/**
 * A 48V hub build that reaches 30 mph, so every headline number has a value on
 * first load. The presets below are shapes, not product specs - they exist so a
 * slider isn't the first thing a reader has to understand.
 */
const DEFAULTS: SpeedSetup = {
  batteryAmps: 30,
  phaseAmps: 60,
  limiterMph: 0,
  kv: 9,
  ratio: 1,
  windingOhm: 0.3,
  cellsSeries: 13,
  cellVolts: 4.2,
  packOhm: 0.05,
  tireDiameterIn: 26.5,
  crr: 0.01,
  weightLb: 210,
  cda: 0.6,
  grade: 0,
};

const LAYOUTS = [
  { id: "dd", label: "Direct-drive hub", kv: 9, ratio: 1, windingOhm: 0.3 },
  { id: "geared", label: "Geared hub", kv: 32, ratio: 5, windingOhm: 0.18 },
  { id: "mid", label: "Mid-drive", kv: 89, ratio: 12, windingOhm: 0.12 },
] as const;

const TIRES = [
  { id: "road", label: "Road slick", crr: 0.006 },
  { id: "city", label: "City", crr: 0.01 },
  { id: "gravel", label: "Gravel", crr: 0.014 },
  { id: "knobby", label: "Knobby", crr: 0.02 },
  { id: "fat", label: "Fat", crr: 0.028 },
] as const;

const POSITIONS = [
  { id: "upright", label: "Upright", cda: 0.6 },
  { id: "lean", label: "Leaning in", cda: 0.46 },
  { id: "tuck", label: "Tucked", cda: 0.34 },
] as const;

const PACK_STATES = [
  { id: "full", label: "Full", cellVolts: 4.2 },
  { id: "mid", label: "Mid-ride", cellVolts: 3.9 },
  { id: "low", label: "Low", cellVolts: 3.6 },
] as const;

const LIMITERS = [
  { id: 0, label: "Off" },
  { id: 20, label: "20 mph" },
  { id: 25, label: "25 mph" },
  { id: 28, label: "28 mph" },
] as const;

function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  unit,
  onChange,
  hint,
  accent = VOLT,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit: string;
  onChange: (v: number) => void;
  hint?: string;
  accent?: string;
}) {
  return (
    <label className="lab-slider" style={{ "--lab-accent": accent } as CSSProperties}>
      <span className="lab-slider-top">
        <span className="lab-slider-name">{label}</span>
        <span className="lab-slider-read">
          <Roll value={value.toFixed(step < 1 ? 1 : 0)} />
          <span className="lab-slider-unit"> {unit}</span>
        </span>
      </span>
      <input
        type="range"
        className="lab-range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label={`${label}, ${value} ${unit}`}
      />
      <span className="lab-range-ends" aria-hidden>
        <span>{min}</span>
        <span>{max}</span>
      </span>
      {hint && <span className="lab-slider-hint">{hint}</span>}
    </label>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="lab-group">
      <div className="lab-group-title">{title}</div>
      {children}
    </div>
  );
}

function Choices<T extends { id: string | number; label: string }>({
  items,
  value,
  onPick,
  hint,
}: {
  items: readonly T[];
  value: string;
  onPick: (item: T) => void;
  hint?: string;
}) {
  return (
    <div className="lab-fieldgroup">
      <div className="lab-chipset">
        {items.map((item) => (
          <button
            key={String(item.id)}
            type="button"
            onClick={() => onPick(item)}
            aria-pressed={String(item.id) === value}
            className={`btn lab-chip${String(item.id) === value ? " is-on" : ""}`}
          >
            {item.label}
          </button>
        ))}
      </div>
      {hint && <span className="lab-slider-hint">{hint}</span>}
    </div>
  );
}

/** The three numbers the page exists to answer, kept on screen while the sliders move. */
function Headline({ r }: { r: SpeedResult }) {
  const never = r.zeroTo30s === null && !r.stalled;
  const third = r.stalled ? "-" : never ? "never" : r.zeroTo30s!.toFixed(1);
  const tiles = [
    {
      l: "top speed",
      v: r.stalled ? "0" : r.topMph.toFixed(1),
      unit: "mph",
      note: r.stalled ? "can't launch" : "on the flat",
      tone: r.stalled ? DANGER : r.settled ? VOLT : WARN,
    },
    {
      l: "speed after 5 s",
      v: r.speedAt5sMph.toFixed(1),
      unit: "mph",
      note: "from a standstill",
      tone: "var(--text)",
    },
    {
      l: "0–30 mph",
      v: third,
      unit: never || r.stalled ? "" : "s",
      note: r.stalled ? "can't launch" : never ? `tops out at ${r.topMph.toFixed(0)} mph` : "full throttle",
      tone: r.stalled ? DANGER : never ? WARN : VOLT,
    },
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
          <div className="muted lab-tile-note">{t.note}</div>
        </div>
      ))}
    </div>
  );
}

function TimeChart({ r }: { r: SpeedResult }) {
  const x0 = 40;
  const x1 = 306;
  const yTop = 22;
  const yBot = 158;
  const last = r.curve[r.curve.length - 1];
  const tMax = Math.min(60, Math.max(10, Math.ceil((last?.t ?? 0) + 1)));
  const yMax = Math.max(30, r.topMph) * 1.12;
  const tx = (t: number) => x0 + (Math.min(t, tMax) / tMax) * (x1 - x0);
  const ty = (mph: number) => yBot - (Math.min(mph, yMax) / yMax) * (yBot - yTop);
  const path = r.curve.map((p, i) => `${i ? "L" : "M"}${tx(p.t).toFixed(1)} ${ty(p.mph).toFixed(1)}`).join(" ");

  return (
    <svg viewBox="0 0 320 182" role="img" aria-label={`Speed against time, reaching ${r.topMph.toFixed(1)} mph`}>
      <rect x={x0 - 12} y={yTop - 10} width={x1 - x0 + 24} height={yBot - yTop + 26} rx={8} fill="var(--well)" stroke={FRAME} />
      {[10, 20, 30].map((mph) => (
        <g key={mph}>
          <line x1={x0 - 8} y1={ty(mph)} x2={x1 + 8} y2={ty(mph)} stroke={mph === 30 ? WARN : FRAME} strokeWidth={mph === 30 ? 1.4 : 1} strokeDasharray={mph === 30 ? "3 3" : undefined} />
          <text x={x0 - 10} y={ty(mph) + 3} textAnchor="end" fill={mph === 30 ? WARN : INK} fontSize="7.5" fontFamily="var(--font-mono)">
            {mph}
          </text>
        </g>
      ))}
      <text x={x0 - 10} y={yTop - 1} textAnchor="end" fill={INK} fontSize="7" fontFamily="var(--font-mono)">
        mph
      </text>

      <line x1={tx(5)} y1={yTop} x2={tx(5)} y2={yBot} stroke={BLUE} strokeWidth="1" strokeDasharray="2 3" />
      <text x={tx(5) + 3} y={yTop + 8} fill={BLUE} fontSize="7.5" fontFamily="var(--font-mono)">
                {`5 s · ${r.speedAt5sMph.toFixed(0)} mph`}
      </text>

      {r.curve.length > 1 && <path d={path} fill="none" stroke={VOLT} strokeWidth="2.4" strokeLinejoin="round" />}

      {r.zeroTo30s !== null && r.zeroTo30s <= tMax && (
        <g>
          <circle cx={tx(r.zeroTo30s)} cy={ty(30)} r="3.4" fill={WARN} />
          <text x={Math.min(tx(r.zeroTo30s) + 5, x1 - 40)} y={ty(30) - 6} fill={WARN} fontSize="7.5" fontFamily="var(--font-mono)">
                        {`${r.zeroTo30s.toFixed(1)} s`}
          </text>
        </g>
      )}

      <text x={x0} y={yBot + 14} fill={INK} fontSize="7.5" fontFamily="var(--font-mono)">
        0 s
      </text>
      <text x={x1} y={yBot + 14} textAnchor="end" fill={INK} fontSize="7.5" fontFamily="var(--font-mono)">
                {`${tMax} s`}
      </text>
      {r.stalled && (
        <text x={(x0 + x1) / 2} y={(yTop + yBot) / 2} textAnchor="middle" fill={DANGER} fontSize="9" fontFamily="var(--font-mono)">
          no motion to plot
        </text>
      )}
    </svg>
  );
}

/**
 * Why the top speed is the top speed: three ceilings and one bill.
 *
 * The drive force is the lowest of the three ceilings at every speed, and the
 * bike stops accelerating where that meets what the air, the tires and the hill
 * are asking for. Which ceiling is lowest at that point is the whole answer.
 */
function ForceChart({ r }: { r: SpeedResult }) {
  const x0 = 40;
  const x1 = 306;
  const yTop = 22;
  const yBot = 158;
  const pts = r.forces;
  const xMax = pts[pts.length - 1]?.mph ?? 30;
  const yMax = Math.max(50, ...pts.map((p) => Math.max(p.phase, p.resist))) * 1.15;
  const tx = (mph: number) => x0 + (mph / xMax) * (x1 - x0);
  const ty = (n: number) => yBot - (Math.min(n, yMax) / yMax) * (yBot - yTop);
  const line = (get: (p: (typeof pts)[number]) => number) =>
    pts.map((p, i) => `${i ? "L" : "M"}${tx(p.mph).toFixed(1)} ${ty(get(p)).toFixed(1)}`).join(" ");

  return (
    <div className="lab-fieldgroup">
      <svg viewBox="0 0 320 182" role="img" aria-label={`Push available against push required, by speed. Top speed ${r.topMph.toFixed(1)} mph.`}>
        <rect x={x0 - 12} y={yTop - 10} width={x1 - x0 + 24} height={yBot - yTop + 26} rx={8} fill="var(--well)" stroke={FRAME} />
        <line x1={x0 - 8} y1={ty(yMax * 0.5)} x2={x1 + 8} y2={ty(yMax * 0.5)} stroke={FRAME} strokeWidth="1" />
        <text x={x0 - 10} y={ty(yMax * 0.5) + 3} textAnchor="end" fill={INK} fontSize="7.5" fontFamily="var(--font-mono)">
                    {`${Math.round(yMax * 0.5)} N`}
        </text>

        <path d={line((p) => p.phase)} fill="none" stroke={PINK} strokeWidth="1.6" />
        <path d={line((p) => p.power)} fill="none" stroke={BLUE} strokeWidth="1.6" />
        <path d={line((p) => p.voltage)} fill="none" stroke={VOLT} strokeWidth="1.6" />
        <path d={line((p) => p.resist)} fill="none" stroke="var(--text)" strokeWidth="2" strokeDasharray="4 3" />

        {!r.stalled && r.topMph <= xMax && (
          <g>
            <line x1={tx(r.topMph)} y1={yTop} x2={tx(r.topMph)} y2={yBot} stroke={WARN} strokeWidth="1.2" strokeDasharray="2 2" />
            <text x={Math.min(tx(r.topMph) + 4, x1 - 46)} y={yTop + 9} fill={WARN} fontSize="7.5" fontFamily="var(--font-mono)">
                            {`${r.topMph.toFixed(1)} mph`}
            </text>
          </g>
        )}

        <text x={x0} y={yBot + 14} fill={INK} fontSize="7.5" fontFamily="var(--font-mono)">
          0
        </text>
        <text x={x1} y={yBot + 14} textAnchor="end" fill={INK} fontSize="7.5" fontFamily="var(--font-mono)">
                    {`${xMax.toFixed(0)} mph`}
        </text>
      </svg>
      <div className="lab-slider-hint lab-legend">
        {[
          { c: PINK, l: "phase limit" },
          { c: BLUE, l: "battery limit" },
          { c: VOLT, l: "voltage headroom" },
          { c: "var(--text)", l: "what the road asks for" },
        ].map((k) => (
          <span key={k.l} className="lab-legend-key">
            <span aria-hidden className="lab-legend-rule" style={{ background: k.c }} />
            {k.l}
          </span>
        ))}
      </div>
    </div>
  );
}

function verdict(r: SpeedResult): { lead: string; body: string } {
  if (r.stalled) {
    return {
      lead: "This combination won't move. ",
      body: `The hill and the weight ask for about ${Math.round(r.launch.resist)} N before the bike has moved at all, and this setup can only make ${Math.round(
        r.launch.drive,
      )} N. Lower the hill or the weight - or accept that a bike this heavy needs a bigger motor and a battery that can feed it.`,
    };
  }
  if (r.limitReason === "limiter") {
    return {
      lead: "The controller's speed limit is what's holding this. ",
      body: `With the limiter off, the same parts would run about ${r.unlimitedTopMph.toFixed(
        1,
      )} mph. A limit is a setting, not a fault - but whether you may ride at that speed is a question for your local rules, not for a slider.`,
    };
  }
  if (r.limitReason === "voltage") {
    return {
      lead: "The motor's own voltage is the ceiling. ",
      body: `At about ${r.topMph.toFixed(
        1,
      )} mph the motor's own voltage has used up everything the battery can add, so more current won't push it faster. This is the usual limit on flat ground: a higher pack voltage or a faster-winding motor buys speed, and a bigger current number mostly buys heat.`,
    };
  }
  if (r.limitReason === "power") {
    return {
      lead: "The battery current limit is the ceiling. ",
      body: `The battery can give about ${Math.round(r.packVolts)} V at the limit you set, and the air and tires are asking for more than that at this speed. More phase current won't fix it - the watts have to come from the battery, and the battery, its board, the connectors and the cables all have to cope with whatever you ask for.`,
    };
  }
  return {
    lead: "The phase current limit is the ceiling. ",
    body: `There isn't enough current in the windings to push past what the air and the tires are asking for at this speed. It still pulls hard from a standstill - that part is fine - but it runs out of push before it runs out of voltage.`,
  };
}

export function SpeedLab() {
  const prefs = usePrefs();
  const [throttle] = useLabField("speed", "throttle", 0);
  const [batteryAmps, setBatteryAmps] = useLabField("speed", "batteryAmps", DEFAULTS.batteryAmps);
  const [phaseAmps, setPhaseAmps] = useLabField("speed", "phaseAmps", DEFAULTS.phaseAmps);
  const [limiterMph, setLimiterMph] = useLabField("speed", "limiterMph", DEFAULTS.limiterMph);
  const [kv, setKv] = useLabField("speed", "kv", DEFAULTS.kv);
  const [ratio, setRatio] = useLabField("speed", "ratio", DEFAULTS.ratio);
  const [windingOhm, setWindingOhm] = useLabField("speed", "windingOhm", DEFAULTS.windingOhm);
  const [cellsSeries, setCellsSeries] = useLabField("speed", "cellsSeries", DEFAULTS.cellsSeries);
  const [cellVolts, setCellVolts] = useLabField("speed", "cellVolts", DEFAULTS.cellVolts);
  const [packOhm, setPackOhm] = useLabField("speed", "packOhm", DEFAULTS.packOhm);
  const [tireDiameterIn, setTireDiameterIn] = useLabField("speed", "tireDiameterIn", DEFAULTS.tireDiameterIn);
  const [crr, setCrr] = useLabField("speed", "crr", DEFAULTS.crr);
  const [weightLb, setWeightLb] = useLabField("speed", "weightLb", DEFAULTS.weightLb);
  const [cda, setCda] = useLabField("speed", "cda", DEFAULTS.cda);
  const [grade, setGrade] = useLabField("speed", "grade", DEFAULTS.grade);

  /*
   * A named pack writes this lab's own two inputs - the cell count, and the resistance that
   * capacity buys - and the name is kept beside them. The name only shows while both figures
   * still match the listing, so moving either slider turns a shelf pack back into a hand-sized one.
   */
  const [batteryId, setBatteryId] = useLabField("speed", "batteryId", "");
  const [batteryBrandFilter, setBatteryBrandFilter] = useState("");
  const namedPack = batteryPacks.find((b) => b.id === batteryId) ?? null;
  const pinnedPack =
    namedPack && namedPack.series === cellsSeries && Math.abs(packResistance(namedPack.ampHours) - packOhm) < 0.005
      ? namedPack
      : null;
  const pickPack = (id: string) => {
    const pack = batteryPacks.find((b) => b.id === id) ?? null;
    setBatteryId(id);
    if (!pack) return;
    setCellsSeries(pack.series);
    setPackOhm(Number(packResistance(pack.ampHours).toFixed(3)));
  };

  const setup: SpeedSetup = useMemo(
    () => ({
      batteryAmps,
      phaseAmps,
      limiterMph,
      kv,
      ratio,
      windingOhm,
      cellsSeries,
      cellVolts,
      packOhm,
      tireDiameterIn,
      crr,
      weightLb,
      cda,
      grade,
    }),
    [
      batteryAmps,
      phaseAmps,
      limiterMph,
      kv,
      ratio,
      windingOhm,
      cellsSeries,
      cellVolts,
      packOhm,
      tireDiameterIn,
      crr,
      weightLb,
      cda,
      grade,
    ],
  );

  const r = useMemo(() => simulate(setup), [setup]);
  const say = verdict(r);
  const layoutId = LAYOUTS.find((l) => l.kv === kv && l.ratio === ratio)?.id ?? "custom";
  const tireId = TIRES.find((t) => t.crr === crr)?.id ?? "custom";
  const positionId = POSITIONS.find((p) => p.cda === cda)?.id ?? "custom";
  const packId = PACK_STATES.find((p) => p.cellVolts === cellVolts)?.id ?? "custom";

  const reset = () => {
    setBatteryAmps(DEFAULTS.batteryAmps);
    setPhaseAmps(DEFAULTS.phaseAmps);
    setLimiterMph(DEFAULTS.limiterMph);
    setKv(DEFAULTS.kv);
    setRatio(DEFAULTS.ratio);
    setWindingOhm(DEFAULTS.windingOhm);
    setCellsSeries(DEFAULTS.cellsSeries);
    setCellVolts(DEFAULTS.cellVolts);
    setPackOhm(DEFAULTS.packOhm);
    setTireDiameterIn(DEFAULTS.tireDiameterIn);
    setCrr(DEFAULTS.crr);
    setWeightLb(DEFAULTS.weightLb);
    setCda(DEFAULTS.cda);
    setGrade(DEFAULTS.grade);
    setBatteryId("");
  };

  const touched = useMemo(() => {
    return (
      batteryAmps !== DEFAULTS.batteryAmps ||
      phaseAmps !== DEFAULTS.phaseAmps ||
      limiterMph !== DEFAULTS.limiterMph ||
      kv !== DEFAULTS.kv ||
      ratio !== DEFAULTS.ratio ||
      windingOhm !== DEFAULTS.windingOhm ||
      cellsSeries !== DEFAULTS.cellsSeries ||
      cellVolts !== DEFAULTS.cellVolts ||
      packOhm !== DEFAULTS.packOhm ||
      tireDiameterIn !== DEFAULTS.tireDiameterIn ||
      crr !== DEFAULTS.crr ||
      weightLb !== DEFAULTS.weightLb ||
      cda !== DEFAULTS.cda ||
      grade !== DEFAULTS.grade ||
      batteryId !== ""
    );
  }, [batteryAmps, phaseAmps, limiterMph, kv, ratio, windingOhm, cellsSeries, cellVolts, packOhm, tireDiameterIn, crr, weightLb, cda, grade, batteryId]);

  const resultCardData = useMemo(() => {
    return [
      { label: "Top speed", value: r.topMph.toFixed(1), unit: "mph" },
      { label: "0-30 mph", value: r.zeroTo30s ? r.zeroTo30s.toFixed(1) : "—", unit: r.zeroTo30s ? "s" : undefined },
      { label: "Peak power", value: (r.peakPowerW / 1000).toFixed(2), unit: "kW" },
      { label: "Launch torque", value: r.launchTorqueNm.toFixed(1), unit: "Nm" },
    ];
  }, [r]);

  return (
    <div className="panel lab-plate">
      <LabResultCard id="speed" results={resultCardData} visible={touched} />
      <header className="lab-head">
        <div className="lab-head-row">
          <h2 className="t-h3">
            What this setup would do
          </h2>
          <span className="chip lab-tag" style={{ color: WARN, borderColor: `color-mix(in oklab, ${WARN} 45%, transparent)` }}>
            hypothetical model
          </span>
        </div>
        <p className="muted lab-intro">
          {rich(
            "Enter the parts and it works out the top speed, the speed after five seconds, and the time to 30 mph - then shows which limit you hit. It shows why one change helps and another does nothing.",
          )}
        </p>
      </header>

      <Headline r={r} />

      <div className="lab-grid">
        <div className="lab-col">
          <Group title="Controller">
            <Slider
              label="Battery current limit"
              value={batteryAmps}
              min={SETUP_LIMITS.batteryAmps[0]}
              max={SETUP_LIMITS.batteryAmps[1]}
              unit="A"
              onChange={setBatteryAmps}
              hint="Sets total power. With the pack voltage, this is your watt limit. Most commuter kits sit under 40A; the slider reaches 200A because e-moto and 120V builds do."
            />
            <Slider
              label="Phase current limit"
              value={phaseAmps}
              min={SETUP_LIMITS.phaseAmps[0]}
              max={SETUP_LIMITS.phaseAmps[1]}
              unit="A"
              accent={PINK}
              onChange={setPhaseAmps}
              hint="How much the motor windings see. Sets how hard it pulls from a stop, and how much heat they carry. Reaches 300A for e-moto controllers; a hub motor never needs that."
            />
            <Choices
              items={LIMITERS}
              value={String(limiterMph)}
              onPick={(l) => setLimiterMph(l.id)}
              hint="What the controller is told to stop at. Off means no limit is set."
            />
          </Group>

          <Group title="Motor">
            <Choices
              items={LAYOUTS}
              value={layoutId}
              onPick={(l) => {
                setKv(l.kv);
                setRatio(l.ratio);
                setWindingOhm(l.windingOhm);
              }}
              hint="A typical shape for that layout on a 48V pack - a starting point to edit, not a spec."
            />
            <Slider
              label="KV"
              value={kv}
              min={SETUP_LIMITS.kv[0]}
              max={SETUP_LIMITS.kv[1]}
              step={0.5}
              unit="rpm/V"
              onChange={setKv}
              hint="No-load motor speed per volt. Higher KV spins faster and pulls softer; lower KV is the opposite."
            />
            <Slider
              label="Gear ratio"
              value={ratio}
              min={SETUP_LIMITS.ratio[0]}
              max={SETUP_LIMITS.ratio[1]}
              step={0.5}
              unit=":1"
              onChange={setRatio}
              hint="Motor turns per wheel turn. A direct-drive hub is 1:1; geared hubs and mid-drives step it down."
            />
            <Slider
              label="Winding resistance"
              value={windingOhm}
              min={SETUP_LIMITS.windingOhm[0]}
              max={SETUP_LIMITS.windingOhm[1]}
              step={0.05}
              unit="Ω"
              onChange={setWindingOhm}
              hint="Per phase. This is what makes loaded speed lower than no-load speed."
            />
          </Group>

          <Group title="Battery">
            <PartSelect
              label={bp.batteryLabel}
              value={batteryBrandFilter}
              onChange={setBatteryBrandFilter}
              items={[
                { id: "", label: bp.all },
                ...Array.from(new Set(batteryPacks.map((b) => b.brand))).map((x) => ({ id: x, label: x })),
              ]}
              note={brandCount(batteryBrandFilter, batteryPacks.filter((b) => b.brand === batteryBrandFilter).length, batteryPacks.length, bp.batteries)}
              inlineNote
            />
            <PartSelect
              label={bp.packLabel}
              value={pinnedPack ? batteryId : ""}
              onChange={pickPack}
              items={[
                { id: "", label: bp.batteryNone },
                ...batteryPacks
                  .filter((b) => !batteryBrandFilter || b.brand === batteryBrandFilter)
                  .map((b) => ({ id: b.id, label: packOption(b) }))
              ]}
              note={pinnedPack ? pinnedPack.note : bp.speedNote}
            />
            <Slider
              label="Cells in series"
              value={cellsSeries}
              min={SETUP_LIMITS.cellsSeries[0]}
              max={SETUP_LIMITS.cellsSeries[1]}
              unit={`S · ${(cellsSeries * cellVolts).toFixed(1)}V`}
              onChange={setCellsSeries}
              hint="The size a pack is sold as: 36V is 10S, 48V is 13S, 52V is 14S, 120V is 32S. Voltage is what top speed is made of."
            />
            <Choices
              items={PACK_STATES}
              value={packId}
              onPick={(p) => setCellVolts(p.cellVolts)}
              hint="How full the pack is. The same bike is slower on a half-empty pack."
            />
            <Slider
              label="Pack internal resistance"
              value={packOhm}
              min={SETUP_LIMITS.packOhm[0]}
              max={SETUP_LIMITS.packOhm[1]}
              step={0.01}
              unit="Ω"
              accent={WARN}
              onChange={setPackOhm}
              hint="A healthy pack is a few hundredths of an ohm, and a pack built for 200A is lower still. A cold, worn or badly connected one gives up volts under load."
            />
          </Group>

          <Group title="Tires and weight">
            <Slider
              label="Tire outer diameter"
              value={tireDiameterIn}
              min={SETUP_LIMITS.tireDiameterIn[0]}
              max={SETUP_LIMITS.tireDiameterIn[1]}
              step={0.1}
              unit="in"
              onChange={setTireDiameterIn}
              hint="Measure the inflated tire, not the wheel's name - a 26-inch wheel is usually nearer 26.5 with the tire on."
            />
            <Choices items={TIRES} value={tireId} onPick={(t) => setCrr(t.crr)} hint="Rolling resistance. Knobby and fat tires cost real speed." />
            <Slider
              label="Bike + rider + gear"
              value={weightLb}
              min={SETUP_LIMITS.weightLb[0]}
              max={SETUP_LIMITS.weightLb[1]}
              step={5}
              unit="lb"
              onChange={setWeightLb}
              hint="Everything the motor has to move. Matters most on hills and off the line."
            />
          </Group>

          <Group title="Air and road">
            <Choices items={POSITIONS} value={positionId} onPick={(p) => setCda(p.cda)} hint="How much of you the wind gets to push on." />
            <Slider
              label="Road grade"
              value={grade}
              min={SETUP_LIMITS.grade[0]}
              max={SETUP_LIMITS.grade[1]}
              step={1}
              unit="%"
              onChange={setGrade}
              hint="0 is flat. Negative is downhill, where gravity does the work."
            />
          </Group>

          <button type="button" className="btn btn-ghost lab-reset" onClick={reset}>
            Reset to a 48V hub build
          </button>
        </div>

        <div className="lab-col lab-col-results">
          <div className="speed-pair">
            <div className="panel-flat lab-well speed-emoto">
              <div className="lab-well-title">Bike at {Math.round(Number(throttle) || 0)}% twist</div>
              <EMoto3D
                highlight="motor"
                spin={Number(throttle) || 0}
                quality={prefs.quality}
                label="3D e-moto that rolls with the throttle grip"
              />
              <p className="muted lab-setnote">
                {Number(throttle) > 0
                  ? `${(((Number(throttle) || 0) * r.topMph) / 100).toFixed(1)} mph at this twist of ${r.topMph.toFixed(1)} mph at full grip.`
                  : "Twist the grip to roll the bike."}
              </p>
            </div>
            <aside className="speed-rail" aria-label="Throttle">
              <ThrottleSticker lab="speed" topMph={r.topMph} compact />
            </aside>
          </div>

          <div
            className="lab-reading"
            style={{
              "--lab-status": r.stalled ? DANGER : r.zeroTo30s === null ? WARN : VOLT,
              "--lab-ink": r.stalled ? "var(--danger-soft)" : r.zeroTo30s === null ? "var(--warn-soft)" : "var(--volt-soft)",
            } as CSSProperties}
          >
            <b>{say.lead}</b>
            {rich(say.body)}
            {!r.stalled && r.zeroTo30s === null && (
              <>
                {" "}
                <b>It never reaches 30 mph</b> - it settles at {r.topMph.toFixed(1)} mph, so there is no 0–30 time to give.
              </>
            )}
            {!r.stalled && !r.settled && (
              <>
                {" "}
                It was still accelerating when the model stopped at 90 seconds, so treat {r.topMph.toFixed(1)} mph as a floor.
              </>
            )}
          </div>

          <div className="panel-flat lab-well">
            <div className="lab-well-title">Speed against time</div>
            <TimeChart r={r} />
          </div>

          <div className="panel-flat lab-well">
            <div className="lab-well-title">Push available against push required</div>
            <ForceChart r={r} />
          </div>

          <div className="lab-readouts">
            {[
              { l: "peak launch", v: `${r.peakAccelG.toFixed(2)} g`, note: "ignores wheel and motor spin-up" },
              { l: "power at top speed", v: `${Math.round(r.mechWattsAtTop)} W`, note: "mechanical, at the wheel" },
              { l: "pack sag at top speed", v: `${r.packSagAtTopV.toFixed(1)} V`, note: `of ${r.packVolts.toFixed(1)} V at rest` },
              { l: "no-load speed", v: `${r.unladenMph.toFixed(1)} mph`, note: "what KV and voltage give with no load" },
            ].map((t) => (
              <div key={t.l} className="panel-flat lab-tile">
                <div className="lab-tile-label">{t.l}</div>
                <div className="lab-tile-value">
                  <Roll value={t.v} />
                </div>
                <div className="muted lab-tile-note">{t.note}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <p className="muted lab-note">
        What's left out, on purpose: full throttle from a stop with no pedaling, one overall 85%
        efficiency, no wheel or motor spin-up, no wind, no temperature, no field weakening (the extra
        push some controllers add at speed), no heat-based power cut, and a controller that fades the
        assist over the last mile per hour before its limit. The voltage line is pack voltage minus
        the motor's own voltage and the winding's drop. Treat the numbers as a shape to reason
        with, never as a prediction for your bike - and never as a reason to raise a limit. Sizes come
        from the maker's ratings and the battery's own protection board.
      </p>
    </div>
  );
}
