import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { copy } from "../../data/copy";
import { packSizes } from "../../data/packs";
import { useLabField } from "../../lib/customer";
import { fx } from "../../lib/fx";
import { cellOf, CELLS, CHARGES, HEALTH, LAB_DEFAULTS, LOADS, runLab, tidy, type GraphId, type LabResult, type LabSettings } from "../../lib/labModel";
import { SETUP_LIMITS } from "../../lib/speedModel";
import type { LabView } from "../diorama/labRoom";
import { Slider, Tiles } from "../interactive/LabControls";
import { isGarage, LABS, labCopy, type LabId } from "../interactive/LabTabs";
import { Prose } from "../ui/Prose";
import { rich } from "../ui/Rich";
import { Bays, PartCards, Vitals, type Bay } from "./Bays";
import { LabAbout } from "./LabAbout";
import { LabStage } from "./LabStage";
import { SoundToggle } from "./SoundToggle";

const c = copy.labs.room;
const PINK = "var(--rose)";
const WARN = "var(--warn)";

/** Typical shapes for each motor layout on a 48V pack: a place to start, not a spec. */
const LAYOUTS = [
  { id: "dd", kv: 9, ratio: 1, windingOhm: 0.3 },
  { id: "geared", kv: 32, ratio: 5, windingOhm: 0.18 },
  { id: "mid", kv: 89, ratio: 12, windingOhm: 0.12 },
] as const;
const TIRES = { road: 0.006, city: 0.01, gravel: 0.014, knobby: 0.02, fat: 0.028 } as const;
const POSITIONS = { upright: 0.6, lean: 0.46, tuck: 0.34 } as const;
const LIMITERS = [0, 20, 25, 28] as const;

function Pick<T extends string | number>({ label, items, value, onPick, name, hint }: { label: string; items: readonly T[]; value: T | null; onPick: (v: T) => void; name: (v: T) => string; hint?: string }) {
  return (
    <fieldset className="gar-cards">
      <legend>{label}</legend>
      <div className="labx-chips">
        {items.map((i) => (
          <button key={i} type="button" aria-pressed={i === value} onClick={() => onPick(i)}>
            {name(i)}
          </button>
        ))}
      </div>
      {hint ? <p className="labx-hint">{hint}</p> : null}
    </fieldset>
  );
}

const fill = (text: string, n: Record<string, string>) => text.replace(/\{(\w+)\}/g, (_, k: string) => n[k] ?? "");

/** One sentence on what is holding the speed back. */
function why(m: LabResult) {
  const r = m.speed;
  const n = { top: r.topMph.toFixed(1), free: r.unlimitedTopMph.toFixed(1), need: String(Math.round(r.launch.resist)), have: String(Math.round(r.launch.drive)) };
  return { ...c.why[r.limitReason], body: fill(c.why[r.limitReason].body, n), floor: !r.stalled && !r.settled ? fill(c.why.floor, n) : "" };
}

/** What the load on the Limits tab does to this battery. */
function limitText(m: LabResult, s: LabSettings) {
  const n = {
    watts: m.watts.toLocaleString("en-US"), asked: m.asked.toFixed(0), limit: String(s.batteryAmps), under: m.under.toFixed(1),
    cutoff: m.cutoff.toFixed(1), spare: (m.under - m.cutoff).toFixed(1), lost: (m.volts - m.under).toFixed(1),
  };
  return { title: c.limit[m.state].title, body: fill(c.limit[m.state].body, n) };
}

/**
 * The full-screen Lab, laid out like the Garage: settings on the left, the live room on the
 * right. The three tabs share one battery and one bike, so nothing resets between them.
 */
export function LabRoom({ id }: { id: LabId }) {
  const g = copy.labs.garage;
  const f = <K extends keyof LabSettings>(lab: string, key: K) => useLabField<LabSettings[K]>(lab, key, LAB_DEFAULTS[key]);
  const fields = {
    chemId: f("packs", "chemId"), series: f("packs", "series"), parallel: f("packs", "parallel"), cellAh: f("packs", "cellAh"), packs: f("packs", "packs"),
    charge: f("packs", "charge"), packId: f("packs", "packId"), draw: f("packs", "draw"), charger: f("packs", "charger"),
    batteryAmps: f("speed", "batteryAmps"), phaseAmps: f("speed", "phaseAmps"), limiterMph: f("speed", "limiterMph"), kv: f("speed", "kv"), ratio: f("speed", "ratio"),
    windingOhm: f("speed", "windingOhm"), tireDiameterIn: f("speed", "tireDiameterIn"), crr: f("speed", "crr"), weightLb: f("speed", "weightLb"), cda: f("speed", "cda"), grade: f("speed", "grade"),
    cutoffPerCell: f("limits", "cutoffPerCell"), loadId: f("limits", "loadId"),
  };
  const raw = Object.fromEntries(Object.entries(fields).map(([k, [v]]) => [k, v])) as unknown as LabSettings;
  const key = JSON.stringify(raw);
  const s = useMemo(() => tidy(JSON.parse(key) as LabSettings), [key]);
  const m = useMemo(() => runLab(s), [s]);
  const cell = cellOf(s.chemId);

  const [open, setOpen] = useState<Partial<Record<LabId, string>>>({});
  const [graph, setGraph] = useState<GraphId>("ride");
  const [view, setView] = useState<LabView>("room");
  /** Change a setting, and put its graph on the big display. */
  const set = <K extends keyof LabSettings>(k: K, to: GraphId) => (v: LabSettings[K]) => {
    setGraph(to);
    (fields[k][1] as (x: LabSettings[K]) => void)(v);
  };

  useEffect(() => {
    document.documentElement.classList.add("in-garage");
    return () => document.documentElement.classList.remove("in-garage");
  }, []);

  const pickCell = (next: string) => {
    const n = cellOf(next);
    set("chemId", "ride")(n.id);
    fields.series[1](n.s);
    fields.parallel[1](n.p);
    fields.cellAh[1](n.ah[2]);
    fields.cutoffPerCell[1](n.cutoff);
  };
  const reset = () => {
    fx("slide");
    for (const k of Object.keys(LAB_DEFAULTS) as (keyof LabSettings)[]) (fields[k][1] as (v: unknown) => void)(LAB_DEFAULTS[k]);
  };

  const name = `${s.series}S${s.parallel}P${s.packs > 1 ? ` ×${s.packs}` : ""}`;
  const size = packSizes.find((p) => p.series === s.series && cell.nom === 3.6)?.volts ?? null;
  const limits = limitText(m, s);
  const reason = why(m);
  const chargeState = (
    <Pick label={c.charge} items={CHARGES} value={s.charge as (typeof CHARGES)[number]} onPick={set("charge", id === "limits" ? "sag" : id === "speed" ? "run" : "ride")} name={(i) => c.charges[i]} hint={c.chargeHint} />
  );
  const about = (note: React.ReactNode): Bay => ({
    id: "about", icon: "about", label: c.bays.about,
    body: (
      <>
        {note}
        <LabAbout id={id} />
        <button type="button" className="btn btn-ghost" onClick={reset}>
          {c.reset}
        </button>
      </>
    ),
  });

  const bays: Bay[] =
    id === "speed"
      ? [
          {
            id: "controller", icon: "controller", label: c.bays.controller, value: `${s.batteryAmps} A / ${s.phaseAmps} A`,
            body: (
              <>
                <Slider label={c.batteryAmps} value={s.batteryAmps} min={SETUP_LIMITS.batteryAmps[0]} max={SETUP_LIMITS.batteryAmps[1]} unit="A" onChange={set("batteryAmps", "push")} hint={c.batteryAmpsHint} />
                <Slider label={c.phaseAmps} value={s.phaseAmps} min={SETUP_LIMITS.phaseAmps[0]} max={SETUP_LIMITS.phaseAmps[1]} unit="A" accent={PINK} onChange={set("phaseAmps", "push")} hint={c.phaseAmpsHint} />
                <Pick label={c.limiter} items={LIMITERS} value={LIMITERS.find((l) => l === s.limiterMph) ?? null} onPick={set("limiterMph", "run")} name={(l) => (l ? `${l} mph` : c.off)} hint={c.limiterHint} />
              </>
            ),
          },
          {
            id: "motor", icon: "motor", label: c.bays.motor, value: `${s.kv} KV`,
            body: (
              <>
                <PartCards
                  label={c.layout}
                  value={LAYOUTS.find((l) => l.kv === s.kv && l.ratio === s.ratio)?.id ?? ""}
                  items={LAYOUTS.map((l) => ({ id: l.id, label: c.layouts[l.id], price: `${l.kv} KV` }))}
                  onPick={(x) => {
                    const l = LAYOUTS.find((y) => y.id === x) ?? LAYOUTS[0];
                    set("kv", "run")(l.kv);
                    fields.ratio[1](l.ratio);
                    fields.windingOhm[1](l.windingOhm);
                  }}
                />
                <Slider label="KV" value={s.kv} min={SETUP_LIMITS.kv[0]} max={SETUP_LIMITS.kv[1]} step={0.5} unit="rpm/V" onChange={set("kv", "run")} hint={c.kvHint} />
                <Slider label={c.ratio} value={s.ratio} min={SETUP_LIMITS.ratio[0]} max={SETUP_LIMITS.ratio[1]} step={0.5} unit=":1" onChange={set("ratio", "push")} hint={c.ratioHint} />
                <Slider label={c.winding} value={s.windingOhm} min={SETUP_LIMITS.windingOhm[0]} max={SETUP_LIMITS.windingOhm[1]} step={0.05} digits={2} unit="Ω" onChange={set("windingOhm", "push")} hint={c.windingHint} />
              </>
            ),
          },
          {
            id: "tires", icon: "wheels", label: c.bays.tires, value: `${s.tireDiameterIn.toFixed(1)} in`,
            body: (
              <>
                <Slider label={c.tire} value={s.tireDiameterIn} min={SETUP_LIMITS.tireDiameterIn[0]} max={SETUP_LIMITS.tireDiameterIn[1]} step={0.1} unit="in" onChange={set("tireDiameterIn", "run")} hint={c.tireHint} />
                <Pick label={c.tread} items={Object.keys(TIRES) as (keyof typeof TIRES)[]} value={(Object.keys(TIRES) as (keyof typeof TIRES)[]).find((t) => TIRES[t] === s.crr) ?? null} onPick={(t) => set("crr", "push")(TIRES[t])} name={(t) => c.tires[t]} />
                <Slider label={c.weight} value={s.weightLb} min={SETUP_LIMITS.weightLb[0]} max={SETUP_LIMITS.weightLb[1]} step={5} unit="lb" onChange={set("weightLb", "run")} hint={c.weightHint} />
              </>
            ),
          },
          {
            id: "road", icon: "aero", label: c.bays.road, value: `${s.grade}%`,
            body: (
              <>
                <Slider label={c.grade} value={s.grade} min={SETUP_LIMITS.grade[0]} max={SETUP_LIMITS.grade[1]} unit="%" onChange={set("grade", "push")} hint={c.gradeHint} />
                <Pick label={c.position} items={Object.keys(POSITIONS) as (keyof typeof POSITIONS)[]} value={(Object.keys(POSITIONS) as (keyof typeof POSITIONS)[]).find((p) => POSITIONS[p] === s.cda) ?? null} onPick={(p) => set("cda", "push")(POSITIONS[p])} name={(p) => c.positions[p]} />
                {chargeState}
              </>
            ),
          },
          {
            id: "why", icon: "numbers", label: c.bays.why, value: `${m.speed.topMph.toFixed(1)} mph`,
            body: (
              <>
                <p>
                  <b>{reason.title}</b> {rich(reason.body)} {reason.floor}
                </p>
                <Tiles
                  items={[
                    { l: c.tiles.in5, v: `${m.speed.speedAt5sMph.toFixed(1)} mph` },
                    { l: c.tiles.to30, v: m.speed.zeroTo30s === null ? c.never : `${m.speed.zeroTo30s.toFixed(1)} s` },
                    { l: c.tiles.launch, v: `${m.speed.peakAccelG.toFixed(2)} g` },
                    { l: c.tiles.atTop, v: `${Math.round(m.speed.mechWattsAtTop)} W` },
                    { l: c.tiles.sagTop, v: `${m.speed.packSagAtTopV.toFixed(1)} V` },
                    { l: c.tiles.unladen, v: `${m.speed.unladenMph.toFixed(1)} mph` },
                  ]}
                />
              </>
            ),
          },
          about(<p className="labx-hint">{c.notes.speed}</p>),
        ]
      : id === "limits"
        ? [
            {
              id: "limits", icon: "controller", label: c.bays.limits, value: `${s.batteryAmps} A / ${s.phaseAmps} A`,
              body: (
                <>
                  <Slider label={c.batteryAmps} value={s.batteryAmps} min={SETUP_LIMITS.batteryAmps[0]} max={SETUP_LIMITS.batteryAmps[1]} unit="A" onChange={set("batteryAmps", "sag")} hint={copy.labs.limits.panel.battHint} />
                  <Slider label={c.phaseAmps} value={s.phaseAmps} min={SETUP_LIMITS.phaseAmps[0]} max={SETUP_LIMITS.phaseAmps[1]} unit="A" accent={PINK} onChange={set("phaseAmps", "push")} hint={copy.labs.limits.panel.phaseHint} />
                  <Slider label={copy.labs.limits.panel.cutoffLabel} value={s.cutoffPerCell} min={Number((cell.low * 0.9).toFixed(1))} max={cell.nom} step={0.05} digits={2} unit={`V · ${m.cutoff.toFixed(1)} V pack`} accent="var(--danger)" onChange={set("cutoffPerCell", "sag")} hint={copy.labs.limits.panel.cutoffHint} />
                </>
              ),
            },
            {
              id: "load", icon: "moves", label: c.bays.load, value: `${m.watts.toLocaleString("en-US")} W`,
              body: <PartCards label={c.load} value={s.loadId} items={Object.entries(LOADS).map(([k, w]) => ({ id: k, label: copy.labs.limits.panel.loads[k as keyof typeof LOADS], price: `${w.toLocaleString("en-US")} W` }))} onPick={set("loadId", "sag")} />,
            },
            {
              id: "health", icon: "battery", label: c.bays.health, value: `${Math.round(m.ohm * 1000)} mΩ`,
              body: (
                <>
                  <PartCards label={c.health} value={s.packId} items={(Object.keys(HEALTH) as (keyof typeof HEALTH)[]).map((k) => ({ id: k, label: c.healths[k].name, sub: c.healths[k].sub }))} onPick={set("packId", "sag")} />
                  {chargeState}
                </>
              ),
            },
            {
              id: "result", icon: "numbers", label: c.bays.result, value: limits.title, badge: m.state === "ok" ? 0 : 1,
              body: (
                <>
                  <p>{limits.body}</p>
                  <Tiles
                    items={[
                      { l: c.tiles.asked, v: `${m.asked.toFixed(0)} A` },
                      { l: c.tiles.given, v: `${m.given.toFixed(0)} A` },
                      { l: c.tiles.under, v: `${m.under.toFixed(1)} V` },
                      { l: c.tiles.spare, v: `${(m.under - m.cutoff).toFixed(1)} V`, tone: m.under < m.cutoff ? "var(--danger)" : undefined },
                      { l: c.tiles.heat, v: `${Math.round(m.given * m.given * m.ohm)} W` },
                      { l: c.tiles.launchNm, v: `${m.speed.launchTorqueNm.toFixed(0)} Nm` },
                    ]}
                  />
                </>
              ),
            },
            about(
              <>
                <p className="labx-hint">{copy.labs.limits.panel.footnoteLead}</p>
                <Prose text={copy.labs.limits.panel.footnote} className="labx-hint" />
              </>,
            ),
          ]
        : [
            {
              id: "cell", icon: "battery", label: c.bays.cell, value: c.cells[cell.id].name,
              body: <PartCards label={c.cellType} value={s.chemId} items={CELLS.map((x) => ({ id: x.id, label: c.cells[x.id].name, sub: c.cells[x.id].sub, price: `${x.nom} V` }))} onPick={pickCell} />,
            },
            {
              id: "size", icon: "plan", label: c.bays.size, value: name,
              body: (
                <>
                  {cell.nom === 3.6 ? (
                    <Pick label={c.sold} items={packSizes.filter((p) => [36, 48, 52, 60, 72, 84, 96, 120].includes(p.volts)).map((p) => p.volts)} value={size} onPick={(v) => set("series", "ride")(packSizes.find((p) => p.volts === v)?.series ?? 13)} name={(v) => `${v} V`} />
                  ) : null}
                  <Slider label={cell.id === "sla" ? c.blocks : c.series} value={s.series} min={1} max={cell.sMax} unit={`S · ${m.nom.toFixed(1)} V`} onChange={set("series", "ride")} hint={c.seriesHint} />
                  <Slider label={c.parallel} value={s.parallel} min={1} max={8} unit="P" accent={PINK} onChange={set("parallel", "ride")} hint={c.parallelHint} />
                  <Slider label={cell.id === "sla" ? c.blockAh : c.cellAh} value={s.cellAh} min={cell.ah[0]} max={cell.ah[1]} step={0.1} digits={1} unit="Ah" onChange={set("cellAh", "ride")} hint={c.cellAhHint} />
                </>
              ),
            },
            {
              id: "packs", icon: "weight", label: c.bays.packs, value: `${s.packs}`,
              body: (
                <>
                  <Pick label={c.packs} items={[1, 2, 3, 4]} value={s.packs} onPick={set("packs", "ride")} name={String} hint={c.packsHint} />
                  <p className="labx-warn">{c.packsWarn}</p>
                </>
              ),
            },
            {
              id: "use", icon: "goal", label: c.bays.use, value: `${m.hours.toFixed(1)} h`,
              body: (
                <>
                  <Slider label={c.draw} value={s.draw} min={100} max={1500} step={25} unit="W" onChange={set("draw", "ride")} hint={c.drawHint} />
                  <Slider label={c.charger} value={s.charger} min={1} max={10} step={0.5} digits={1} unit="A" accent={WARN} onChange={set("charger", "charge")} hint={c.chargerHint} />
                  {chargeState}
                </>
              ),
            },
            {
              id: "numbers", icon: "numbers", label: c.bays.numbers, value: `${Math.round(m.wh).toLocaleString("en-US")} Wh`,
              body: (
                <>
                  <p>{rich(fill(c.readBack, { s: String(s.series), v: m.nom.toFixed(1), p: String(s.parallel * s.packs), ah: m.ah.toFixed(1), wh: Math.round(m.wh).toLocaleString("en-US") }))}</p>
                  <Tiles
                    items={[
                      { l: c.tiles.full, v: `${m.full.toFixed(1)} V` },
                      { l: c.tiles.empty, v: `${m.floor.toFixed(1)} V` },
                      { l: c.tiles.draw, v: `${m.amps.toFixed(1)} A` },
                      { l: c.tiles.perRow, v: `${m.perRow.toFixed(1)} A` },
                      { l: c.tiles.time, v: `${m.hours.toFixed(1)} h` },
                      { l: c.tiles.charge, v: `${m.chargeLow.toFixed(1)}–${m.chargeHigh.toFixed(1)} h` },
                    ]}
                  />
                  <p className="labx-hint">{c.cells[cell.id].tail}</p>
                </>
              ),
            },
            about(<p className="labx-hint">{c.notes.packs}</p>),
          ];

  /* Opening a group of settings brings up the graph it moves. */
  const GRAPHS: Record<string, GraphId> = { controller: "push", motor: "run", tires: "run", road: "push", why: "push", limits: "sag", load: "sag", health: "sag", result: "sag" };
  const bay = open[id] ?? bays[0].id;
  useEffect(() => setGraph(GRAPHS[bay] ?? (id === "speed" ? "run" : id === "limits" ? "sag" : "ride")), [bay, id]);
  /* The camera goes to what the open settings change: the battery on the table, or the screens. */
  const [placed, setPlaced] = useState(false);
  useEffect(() => {
    setView(id === "speed" ? "speed" : id === "limits" ? "limits" : bay === "use" || bay === "numbers" ? "limits" : "pack");
    if (placed) fx("servo");
    setPlaced(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, bay]);

  return (
    <div className="gar labx">
      <h1 className="sr-only">{copy.labs.doors.lab.title}</h1>
      <div className="gar-stage">
        <LabStage settings={s} graph={graph} view={view} onView={setView} label={fill(c.stage, { pack: name, v: m.nom.toFixed(1), top: m.speed.topMph.toFixed(0) })} />
        <div className="labx-views" role="group" aria-label={c.viewsLabel}>
          {(Object.keys(c.views) as (keyof typeof c.views)[]).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={v === view}
              onClick={() => {
                fx("servo");
                setView(v);
              }}
            >
              {c.views[v]}
            </button>
          ))}
        </div>
      </div>
      <header className="gar-top">
        <Link to="/labs" className="gar-exit">
          {g.leaveLab}
        </Link>
        <nav className="gar-tabs" aria-label={copy.labs.doors.lab.title}>
          {LABS.filter((l) => !isGarage(l.id)).map((l) => (
            <Link key={l.id} to={`/labs?lab=${l.id}`} replace aria-current={l.id === id ? "page" : undefined}>
              {labCopy(l.id).label}
            </Link>
          ))}
        </nav>
        <Link to="/labs?lab=build" className="gar-exit">
          {copy.labs.doors.garage.title}
        </Link>
      </header>
      <SoundToggle />
      <Bays bays={bays} open={bay} onOpen={(b) => setOpen({ ...open, [id]: b })} label={labCopy(id).label} />
      <Vitals
        items={[
          { label: g.top, value: m.speed.topMph, unit: "mph", full: 80 },
          { label: c.vitals.volts, value: m.nom, unit: "V", digits: 1, full: 120 },
          { label: c.vitals.energy, value: m.wh, unit: "Wh", full: 3000 },
          { label: c.vitals.under, value: m.under, unit: "V", digits: 1, full: m.volts },
        ]}
        alert={m.state === "ok" ? undefined : limits.title}
        onAlert={() => {
          setGraph("sag");
          setView("big");
        }}
      />
    </div>
  );
}
