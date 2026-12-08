import { useMemo } from "react";
import { useLabField } from "../../lib/customer";
import { Slider, Tiles } from "./LimitLab";
import { LabResultCard } from "./LabConversion";

const STRUCT = "var(--art-2)";
const VOLT = "var(--volt)";
const WARN = "var(--warn)";
const DANGER = "var(--danger)";

/**
 * Per-unit voltage windows are the general chemistry behaviour every cell of that
 * type shares - not one maker's datasheet. The label says typical so nobody reads a
 * specific cell's limits out of this. `sMax` is the same ceiling in every lab: the
 * chain stops where the shop's highest pack class ends, a little under 120V nominal.
 */
const CHEMS = [
  {
    id: "liion",
    label: "Li-ion",
    unit: "cell",
    nom: 3.6,
    full: 4.2,
    low: 2.8,
    ahMin: 1.1,
    ahMax: 5.5,
    ahDefault: 3,
    sDefault: 13,
    sMax: 32,
    tail: "Li-ion stores the most energy for the weight, and its protection board is what decides where the top and bottom actually are.",
  },
  {
    id: "lifepo4",
    label: "LiFePO4",
    unit: "cell",
    nom: 3.2,
    full: 3.65,
    low: 2.5,
    ahMin: 1.5,
    ahMax: 3.2,
    ahDefault: 2.5,
    sDefault: 15,
    sMax: 37,
    tail: "LiFePO4 is heavier for the same watt-hours and holds a flatter voltage line, which is why its state-of-charge estimate is so often wrong.",
  },
  {
    id: "sla",
    label: "Lead-acid",
    unit: "12V block",
    nom: 12,
    full: 13.8,
    low: 10.5,
    ahMin: 4,
    ahMax: 30,
    ahDefault: 12,
    sDefault: 4,
    sMax: 10,
    tail: "Lead-acid wants charging after every ride. Left discharged, the plates sulfate and the capacity does not come back.",
  },
] as const;

type Chem = (typeof CHEMS)[number];

export function PackLab() {
  const [chemId, setChemId] = useLabField<(typeof CHEMS)[number]["id"]>("packs", "chemId", "liion");
  const chem = CHEMS.find((c) => c.id === chemId)! as Chem;
  const [seriesStored, setSeries] = useLabField("packs", "series", 13);
  /** A saved bike can hold a chain length that another chemistry would never reach. */
  const series = Math.min(seriesStored, chem.sMax);
  const [parallel, setParallel] = useLabField("packs", "parallel", 4);
  const [cellAh, setCellAh] = useLabField("packs", "cellAh", 3);
  const [draw, setDraw] = useLabField("packs", "draw", 350);
  const [charger, setCharger] = useLabField("packs", "charger", 4);

  const m = useMemo(() => {
    const nom = series * chem.nom;
    const full = series * chem.full;
    const cutoff = series * chem.low;
    const ah = parallel * cellAh;
    const wh = nom * ah;
    const amps = draw / nom;
    return {
      nom,
      full,
      cutoff,
      ah,
      wh,
      amps,
      perString: amps / parallel,
      hours: wh / draw,
      chargeLow: ah / charger,
      chargeHigh: (ah / charger) * 1.4,
    };
  }, [series, parallel, cellAh, draw, charger, chem]);

  const cols = series;
  const rows = Math.min(parallel, 8);
  /** A 33-cell chain has to fit the same box as a 13-cell one, so the dots shrink to keep their gaps. */
  const dotR = Math.min(5.8, (cols > 1 ? 252 / (cols - 1) : 20) / 2 - 0.8);
  const scale = (v: number) => 20 + (v / (m.full || 1)) * 270;

  const touched = useMemo(() => {
    return (
      chemId !== "liion" ||
      series !== 13 ||
      parallel !== 4 ||
      cellAh !== 3 ||
      draw !== 350 ||
      charger !== 4
    );
  }, [chemId, series, parallel, cellAh, draw, charger]);

  const resultCardData = useMemo(() => {
    return [
      { label: "Nominal voltage", value: m.nom.toFixed(1), unit: "V" },
      { label: "Capacity", value: m.ah.toFixed(1), unit: "Ah" },
      { label: "Energy", value: Math.round(m.wh).toString(), unit: "Wh" },
      { label: "Runtime", value: m.hours.toFixed(1), unit: "hr" },
    ];
  }, [m]);

  return (
    <div className="panel" style={{ padding: 20, display: "grid", gap: 18 }}>
      <LabResultCard id="packs" results={resultCardData} visible={touched} />
      <header style={{ display: "grid", gap: 6 }}>
        <div style={{ display: "flex", gap: 9, alignItems: "center", flexWrap: "wrap" }}>
          <h2 className="t-h3">
            Reading the numbers on a pack label
          </h2>
          <span className="chip" style={{ color: WARN, borderColor: `color-mix(in oklab, ${WARN} 45%, transparent)` }}>
            label arithmetic
          </span>
        </div>
        <p className="muted" style={{ margin: 0, fontSize: 14.6, lineHeight: 1.7, maxWidth: 660 }}>
          13S4P means 13 cells in series and 4 in parallel. Series stacks volts, parallel stacks
          capacity. Build the pack the label describes and the numbers come out of the drawing, not
          out of a guess.
        </p>
      </header>

      <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(268px, 1fr))", alignItems: "start" }}>
        <div style={{ display: "grid", gap: 14 }}>
          <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
            {CHEMS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setChemId(c.id);
                  setSeries(c.sDefault);
                  setCellAh(c.ahDefault);
                  setParallel(c.id === "sla" ? 2 : 4);
                }}
                className="btn"
                style={{
                  padding: "8px 12px",
                  fontSize: 13,
                  background: c.id === chemId ? "var(--raise)" : "var(--panel)",
                  borderColor: c.id === chemId ? `color-mix(in oklab, ${VOLT} 55%, transparent)` : "var(--line)",
                  color: "var(--text)",
                }}
              >
                {c.label}
              </button>
            ))}
          </div>

          <Slider
            label="Units in series"
            value={series}
            min={1}
            max={chem.sMax}
            unit={`× ${chem.nom}V · ${m.nom.toFixed(1)}V nominal`}
            onChange={setSeries}
            hint={`Each ${chem.unit} in a chain adds its voltage. This is the number that sets the bike's "48V" or "52V", and the chain stops just under 120V nominal.`}
          />
          <Slider
            label="Rows in parallel"
            value={parallel}
            min={1}
            max={8}
            unit="rows"
            accent="var(--rose)"
            onChange={setParallel}
            hint="Same cells side by side: voltage stays put, capacity grows and the current splits across the rows."
          />
          <Slider
            label={`Capacity per ${chem.unit}`}
            value={cellAh}
            min={chem.ahMin}
            max={chem.ahMax}
            step={0.1}
            digits={1}
            unit="Ah"
            onChange={setCellAh}
            hint="Read it off the cell or block label - this is an input, not a recommendation."
          />
          <Slider
            label="Average draw on your rides"
            value={draw}
            min={100}
            max={1500}
            step={25}
            unit="W"
            onChange={setDraw}
            hint="Assist level, wind, tires, hills and your weight all move this. Use a typical ride, not the steepest one."
          />
          <Slider
            label="Charger output"
            value={charger}
            min={1}
            max={10}
            step={0.5}
            digits={1}
            unit="A"
            onChange={setCharger}
            hint="From the charger's own label. A charger that isn't matched to the pack is a fire problem, not a speed problem."
          />
        </div>

        <div style={{ display: "grid", gap: 12, minWidth: 0 }}>
          <div className="panel-flat" style={{ padding: 10 }}>
            <svg viewBox="0 0 320 200" role="img" aria-label={`A ${series} by ${parallel} grid of ${chem.unit}s at ${m.nom.toFixed(0)} volts and ${m.ah.toFixed(1)} amp hours`}>
              <rect x="12" y="14" width="296" height="130" rx="8" fill="var(--well)" stroke={STRUCT} strokeWidth="1" />
              {Array.from({ length: cols * rows }, (_, n) => {
                const i = n % cols;
                const j = Math.floor(n / cols);
                const x = cols > 1 ? 34 + i * (252 / (cols - 1)) : 160;
                const y = rows > 1 ? 44 + j * Math.min(88 / (rows - 1), 13) : 92;
                return (
                  <circle
                    key={n}
                    cx={x.toFixed(1)}
                    cy={y.toFixed(1)}
                    r={dotR.toFixed(2)}
                    fill={VOLT}
                    opacity={((rows - j) / rows) * 0.72 + 0.24}
                    stroke={STRUCT}
                    strokeWidth="0.8"
                  />
                );
              })}
              <text x="18" y="29" fill="var(--muted-2)" fontSize="8.5" fontFamily="var(--font-mono)">
                                {`series → ${series} ${chem.unit}s = ${m.nom.toFixed(1)}V`}
              </text>
              <text x="18" y="157" fill="var(--muted-2)" fontSize="8.5" fontFamily="var(--font-mono)">
                ↓ parallel: {parallel} row{parallel > 1 ? "s" : ""} share {m.amps.toFixed(0)}A - {m.perString.toFixed(1)}A each
              </text>

              <path d="M20 170 H290" stroke={STRUCT} strokeWidth="1" />
              {[
                { v: m.cutoff, c: DANGER, t: "cutoff" },
                { v: m.nom, c: "var(--muted-2)", t: "nominal" },
                { v: m.full, c: VOLT, t: "full" },
              ].map((k) => (
                <g key={k.t}>
                  <path d={`M${scale(k.v).toFixed(1)} 166 V178`} stroke={k.c} strokeWidth="2" />
                  <text x={scale(k.v).toFixed(1)} y="187" textAnchor="middle" fill={k.c} fontSize="7.8" fontFamily="var(--font-mono)">
                    {k.v.toFixed(1)}V
                  </text>
                  <text x={scale(k.v).toFixed(1)} y="196" textAnchor="middle" fill="var(--muted-3)" fontSize="7.4" fontFamily="var(--font-mono)">
                    {k.t}
                  </text>
                </g>
              ))}
            </svg>
          </div>

          <Tiles
            items={[
              { l: "pack name", v: chem.id === "sla" ? `${series} × 12V${parallel > 1 ? ` ×${parallel}P` : ""}` : `${series}S${parallel}P`, note: "what the label says" },
              { l: "nominal", v: `${m.nom.toFixed(1)}V`, tone: VOLT, note: "the '48V' or '52V' name" },
              { l: "capacity", v: `${m.ah.toFixed(1)}Ah`, note: "amp-hours at nominal volts" },
              { l: "energy", v: `${m.wh.toFixed(0)}Wh`, tone: VOLT, note: "volts × amp-hours" },
              { l: "at your draw", v: `${m.hours.toFixed(1)} h`, tone: m.hours < 1 ? DANGER : m.hours < 2 ? WARN : VOLT, note: "watt-hours ÷ your average watts" },
              { l: "charge time", v: `${m.chargeLow.toFixed(1)}–${m.chargeHigh.toFixed(1)} h`, note: "the last stretch slows down" },
            ]}
          />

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
            <b>Reading it back. </b>
            {series} {chem.unit}s in series is {m.nom.toFixed(1)}V nominal, and {parallel} row
            {parallel > 1 ? "s" : ""} of {cellAh.toFixed(1)}Ah is {m.ah.toFixed(1)}Ah, so the pack is{" "}
            <b>{m.wh.toFixed(0)}Wh</b> - the figure that decides how far you get. Volts set what the
            motor can do with them; amp-hours set how long it can keep doing it. Your {draw}W average
            draw is {m.amps.toFixed(1)}A out of that pack, split {m.perString.toFixed(1)}A per row.{" "}
            {chem.tail}
          </div>
        </div>
      </div>

      <p className="muted" style={{ fontSize: 13, lineHeight: 1.65, margin: 0 }}>
        What this cannot tell you, on purpose: whether a pack is safe to build, charge or keep
        riding. Cell matching, the protection board's current limit, fuse and wire sizes, connector
        ratings and balance leads are a builder's job and the maker's numbers, not arithmetic. Range
        in miles is missing too - it depends on the rider and the weather more than the label.
      </p>
    </div>
  );
}
