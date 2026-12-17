import { useMemo, type CSSProperties } from "react";
import { useLabField } from "../../lib/customer";
import { usePrefs } from "../../lib/usePrefs";
import { BatteryPack3D } from "../ui/BatteryPack3D";
import { Slider, Tiles } from "./LimitLab";
import { LabResultCard } from "./LabConversion";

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
  const prefs = usePrefs();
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
    <div className="panel lab-plate">
      <LabResultCard id="packs" results={resultCardData} visible={touched} />
      <header className="lab-head">
        <div className="lab-head-row">
          <h2 className="t-h3">
            Reading the numbers on a pack label
          </h2>
          <span className="chip" style={{ color: WARN, borderColor: `color-mix(in oklab, ${WARN} 45%, transparent)` }}>
            label arithmetic
          </span>
        </div>
        <p className="muted lab-intro">
          13S4P means 13 cells in series and 4 in parallel. Series stacks volts, parallel stacks
          capacity. Build the pack the label describes and the numbers come out of the drawing, not
          out of a guess.
        </p>
      </header>

      <div className="lab-grid">
        <div className="lab-col">
          <div className="lab-chipset" role="group" aria-label="Chemistry">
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
                className={c.id === chemId ? "btn lab-chip is-on" : "btn lab-chip"}
                aria-pressed={c.id === chemId}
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

        <div className="lab-col lab-col-results">
          <BatteryPack3D
            mode="interactive"
            series={series}
            parallel={parallel}
            cellVolts={chem.nom}
            quality={prefs.quality}
            label={`Interactive 3D pack: ${series} ${chem.unit}s in series, ${parallel} in parallel, ${m.nom.toFixed(1)} volts, ${m.ah.toFixed(1)} amp hours`}
            hint="Drag to rotate · scroll to zoom · click a cell"
            legend={`${series}S${parallel}P · ${m.nom.toFixed(1)} V · ${m.ah.toFixed(1)} Ah`}
          />
          <p className="muted lab-setnote pack3d-scale">
            Cutoff {m.cutoff.toFixed(1)} V · Nominal {m.nom.toFixed(1)} V · Full {m.full.toFixed(1)} V · {m.amps.toFixed(1)} A total, {m.perString.toFixed(1)} A per row at your draw
          </p>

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

          <div className="lab-reading" style={{ "--lab-status": VOLT, "--lab-ink": "var(--volt-soft)" } as CSSProperties}>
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

      <p className="muted lab-note">
        What this cannot tell you, on purpose: whether a pack is safe to build, charge or keep
        riding. Cell matching, the protection board's current limit, fuse and wire sizes, connector
        ratings and balance leads are a builder's job and the maker's numbers, not arithmetic. Range
        in miles is missing too - it depends on the rider and the weather more than the label.
      </p>
    </div>
  );
}
