import { useMemo, useState } from "react";
import { copy } from "../../data/copy";
import { MOD_LIST, MODS_STOCK, type ModId } from "../../data/mods";
import { batteryPacks } from "../../data/builds";
import { useLabField } from "../../lib/customer";
import { planMods, type ModsConfig } from "../../lib/modsModel";
import { Scene } from "../anim/Scene";
import { STOCK_RIG } from "../anim/rig";
import { LabResultCard } from "./LabConversion";
import { ThrottleSticker } from "./ThrottleSticker";
import { PartSelect, brandCount, packOption } from "./PartSelect";

const bp = copy.labs.brandPick;

const p = copy.labs.mods;

const VOLT = "var(--volt)";
const WARN = "var(--warn)";
const DANGER = "var(--danger)";
const CYAN = "var(--cyan)";

export function ModsLab() {
  const [shunt, setShunt] = useLabField("mods", "shunt", MODS_STOCK.shunt);
  const [weight, setWeight] = useLabField("mods", "weight", MODS_STOCK.weight);
  const [cooling, setCooling] = useLabField("mods", "cooling", MODS_STOCK.cooling);
  const [aero, setAero] = useLabField("mods", "aero", MODS_STOCK.aero);
  const [field, setField] = useLabField("mods", "field", MODS_STOCK.field);
  const [battery, setBattery] = useLabField("mods", "battery", MODS_STOCK.battery);
  const [drivetrain, setDrivetrain] = useLabField("mods", "drivetrain", MODS_STOCK.drivetrain);

  /*
   * The pack the mods sit on. `battery` above is a mod level - a number of watts of cooling
   * asked of the pack - so the named part is held under its own local name and written into the
   * base config's `batteryId`, which is the key the build and tuning labs use for the same thing.
   *
   * Only the capacity is written. Every pack in the shop's table is 16S or more, and this lab's
   * bike is a stock 13S BBS02 whose box tops out at 55V, so a pack's volts do not belong on this
   * base no matter which one is picked. Sizing a controller to a bigger pack is the build lab's
   * question, and asking it here would either clamp every pick or warn on all of them.
   */
  const [packId, setPackId] = useLabField("mods", "batteryId", "");
  const [packAh, setPackAh] = useLabField("mods", "ampHours", MODS_STOCK.ampHours);
  const [batteryBrandFilter, setBatteryBrandFilter] = useState("");
  const namedPack = batteryPacks.find((b) => b.id === packId) ?? null;
  const pickPack = (id: string) => {
    const pack = batteryPacks.find((b) => b.id === id) ?? null;
    setPackId(id);
    if (!pack) return;
    setPackAh(pack.ampHours);
  };

  const setters: Record<ModId, (v: number) => void> = {
    shunt: setShunt,
    weight: setWeight,
    cooling: setCooling,
    aero: setAero,
    field: setField,
    battery: setBattery,
    drivetrain: setDrivetrain,
  };

  const cfg = useMemo<ModsConfig>(
    () => ({
      base: {
        motorId: MODS_STOCK.motorId,
        controllerId: MODS_STOCK.controllerId,
        wheelId: MODS_STOCK.wheelId,
        frontWheelId: null,
        sprocketId: null,
        batteryId: namedPack ? packId : null,
        frameId: MODS_STOCK.frameId,
        suspId: MODS_STOCK.suspId,
        series: MODS_STOCK.series,
        ampHours: packAh,
        cruiseMph: MODS_STOCK.cruiseMph,
        weightLb: MODS_STOCK.weightLb,
        budgetUsd: 1800,
      },
      shunt,
      weight,
      cooling,
      aero,
      field,
      battery,
      drivetrain,
    }),
    [shunt, weight, cooling, aero, field, battery, drivetrain, packId, packAh],
  );

  const result = planMods(cfg);
  const activeMods = MOD_LIST.filter((m) => {
    const val = cfg[m.id as keyof typeof cfg];
    return typeof val === "number" && val > 0;
  });

  // Calculate total cost range of active mods
  const totalCostRange = activeMods.reduce(
    (acc, mod) => {
      const val = cfg[mod.id as keyof typeof cfg] as number;
      const level = mod.levels.find((l) => l.value === val);
      return {
        min: acc.min + (level?.costRange?.min ?? 0),
        max: acc.max + (level?.costRange?.max ?? 0),
      };
    },
    { min: 0, max: 0 },
  );

  const reset = () => {
    setShunt(0);
    setWeight(0);
    setCooling(0);
    setAero(0);
    setField(0);
    setBattery(0);
    setDrivetrain(0);
    setPackId("");
    setPackAh(MODS_STOCK.ampHours);
  };

  const touched = useMemo(() => {
    return (
      shunt !== MODS_STOCK.shunt ||
      weight !== MODS_STOCK.weight ||
      cooling !== MODS_STOCK.cooling ||
      aero !== MODS_STOCK.aero ||
      field !== MODS_STOCK.field ||
      battery !== MODS_STOCK.battery ||
      drivetrain !== MODS_STOCK.drivetrain ||
      packId !== ""
    );
  }, [shunt, weight, cooling, aero, field, battery, drivetrain, packId]);

  const resultCardData = useMemo(() => {
    return [
      { label: "Top speed", value: result.topMph.toFixed(1), unit: "mph" },
      { label: "Range", value: Math.round(result.rangeMiles).toString(), unit: "mi" },
      { label: "Active mods", value: activeMods.length.toString() },
      { label: "Mod cost", value: `$${totalCostRange.min}-$${totalCostRange.max}` },
    ];
  }, [result, activeMods, totalCostRange]);

  /*
   * The grip in the floating sticker writes this field, and the bike below is what it drives. The
   * rate comes from the grip rather than from the figure-mod slider because the speed the grip
   * quotes already has field weakening in it, so the wheels would be paid for twice.
   */
  const [throttle] = useLabField("mods", "throttle", 0);

  /* The stock bike with this lab's mods bolted on, drawn by the scene the grip rolls. */
  const rigSpec = { ...STOCK_RIG, motorKind: "mid" as const, shunt, cooling, aero, field, batteryCooling: battery, drivetrain, weight, spin: Number(throttle) || 0 };

  return (
    <div style={{ display: "grid", gap: 20 }}>
      <LabResultCard id="mods" results={resultCardData} visible={touched} />
      <ThrottleSticker lab="mods" topMph={result.topMph} />
      <div style={{ display: "grid", gap: 10 }}>
        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, letterSpacing: "0.02em" }}>{p.title}</h3>
        <p className="muted" style={{ margin: 0, fontSize: 13.5, lineHeight: 1.6 }}>{p.lede}</p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <span className="chip" style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em", background: `color-mix(in oklab, ${WARN} 15%, transparent)`, color: WARN }}>
            {p.hypothetical}
          </span>
        </div>
      </div>

      <div className="lab-side">
        <div style={{ display: "grid", gap: 14, minWidth: 0 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
        <div className="panel-flat" style={{ padding: 13 }}>
          <div style={{ fontSize: 10.8, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--muted)" }}>{p.tiles.top}</div>
          <div style={{ fontFamily: "var(--font-mono)", fontSize: 22, marginTop: 4, color: VOLT }}>
            {result.topMph.toFixed(1)} <span style={{ fontSize: 12, color: "var(--muted)" }}>mph</span>
          </div>
          <div style={{ fontSize: 11.5, marginTop: 4, color: "var(--muted)" }}>
            {p.tiles.topNote} <b style={{ color: VOLT }}>{result.baseTopMph.toFixed(1)}</b>
          </div>
        </div>
        <div className="panel-flat" style={{ padding: 13 }}>
          <div style={{ fontSize: 10.8, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--muted)" }}>{p.tiles.sustained}</div>
          <div style={{ fontFamily: "var(--font-mono)", fontSize: 22, marginTop: 4, color: CYAN }}>
            {Math.round(result.sustainedW)} <span style={{ fontSize: 12, color: "var(--muted)" }}>W</span>
          </div>
          <div style={{ fontSize: 11.5, marginTop: 4, color: "var(--muted)" }}>
            {p.tiles.sustainedNote} <b style={{ color: CYAN }}>{Math.round(result.baseSustainedW)}</b>
          </div>
        </div>
        <div className="panel-flat" style={{ padding: 13 }}>
          <div style={{ fontSize: 10.8, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--muted)" }}>{p.tiles.range}</div>
          <div style={{ fontFamily: "var(--font-mono)", fontSize: 22, marginTop: 4, color: "var(--info)" }}>
            {Math.round(result.rangeMiles)} <span style={{ fontSize: 12, color: "var(--muted)" }}>mi</span>
          </div>
          <div style={{ fontSize: 11.5, marginTop: 4, color: "var(--muted)" }}>
            {p.tiles.rangeNote} <b style={{ color: "var(--info)" }}>{Math.round(result.baseRangeMiles)}</b>
          </div>
        </div>
        <div className="panel-flat" style={{ padding: 13 }}>
          <div style={{ fontSize: 10.8, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--muted)" }}>{p.tiles.launch}</div>
          <div style={{ fontFamily: "var(--font-mono)", fontSize: 22, marginTop: 4, color: "var(--rose)" }}>
            {result.launchSec.toFixed(1)} <span style={{ fontSize: 12, color: "var(--muted)" }}>s</span>
          </div>
          <div style={{ fontSize: 11.5, marginTop: 4, color: "var(--muted)" }}>
            {p.tiles.launchNote} <b style={{ color: "var(--rose)" }}>{result.baseLaunchSec.toFixed(1)}</b>
          </div>
        </div>
        {totalCostRange.max > 0 && (
          <div className="panel-flat" style={{ padding: 13, gridColumn: "1 / -1" }}>
            <div style={{ fontSize: 10.8, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--muted)" }}>Estimated mod cost (used/aftermarket)</div>
            <div style={{ fontFamily: "var(--font-mono)", fontSize: 22, marginTop: 4, color: VOLT }}>
              ${totalCostRange.min}–{totalCostRange.max}
            </div>
            <div style={{ fontSize: 11.5, marginTop: 4, color: "var(--muted)" }}>
              Total for {activeMods.length} active mod{activeMods.length !== 1 ? "s" : ""}
            </div>
          </div>
        )}
      </div>

      <div style={{ display: "grid", gap: 12 }}>
        <PartSelect
          label={bp.batteryLabel}
          value={batteryBrandFilter}
          onChange={setBatteryBrandFilter}
          items={[
            { id: "", label: bp.all },
            ...Array.from(new Set(batteryPacks.map((b) => b.brand))).map((x) => ({ id: x, label: x })),
          ]}
          note={brandCount(batteryBrandFilter, batteryPacks.filter((b) => b.brand === batteryBrandFilter).length, batteryPacks.length, bp.batteries)}
        />
        <PartSelect
          label={bp.packLabel}
          value={packId}
          onChange={pickPack}
          items={[
            { id: "", label: bp.batteryNone },
            ...batteryPacks
              .filter((b) => !batteryBrandFilter || b.brand === batteryBrandFilter)
              .map((b) => ({ id: b.id, label: packOption(b) }))
          ]}
          /*
           * Not `namedPack.note`: those lines describe the pack as sold, including the voltage and
           * the controller that wants it, and this lab keeps the stock box. A 96V sentence under a
           * 48V rule reads like a contradiction.
           */
          note={bp.modsNote}
        />
      </div>

      <div style={{ display: "grid", gap: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
          <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700, letterSpacing: "0.02em" }}>{p.modsTitle}</h3>
          <button type="button" className="btn btn-ghost" onClick={reset} style={{ padding: "6px 10px", fontSize: 12 }}>
            {p.reset}
          </button>
        </div>

        {MOD_LIST.map((mod) => {
          const val = cfg[mod.id as keyof typeof cfg] as number;
          const active = val > 0;
          const levels = mod.levels;
          const offLevel = levels[0];
          const activeLevels = levels.slice(1);
          const currentLevel = active ? levels.find((l) => l.value === val) ?? activeLevels[0] : null;
          const selectedLevelId = currentLevel?.id ?? activeLevels[0].id;
          const setter = setters[mod.id];

          return (
            <div
              key={mod.id}
              style={{
                border: `1px solid color-mix(in oklab, ${active ? (mod.severity === "danger" ? DANGER : WARN) : "var(--line-soft)"} 40%, transparent)`,
                background: `color-mix(in oklab, ${active ? (mod.severity === "danger" ? DANGER : WARN) : "var(--well)"} 6%, transparent)`,
                borderRadius: 10,
                padding: "11px 12px",
                display: "grid",
                gap: 8,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: 13.4, fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setter(activeLevels[0].value);
                      } else {
                        setter(offLevel.value);
                      }
                    }}
                    style={{ accentColor: mod.severity === "danger" ? "var(--danger)" : "var(--warn)", width: 16, height: 16, cursor: "pointer" }}
                  />
                  {mod.label}
                </label>
                {active && (
                  <select
                    value={selectedLevelId}
                    onChange={(e) => {
                      const level = levels.find((l) => l.id === e.target.value);
                      if (level) setter(level.value);
                    }}
                    style={{
                      background: "var(--well-deep)",
                      color: mod.severity === "danger" ? "var(--danger-soft)" : "var(--warn-soft)",
                      border: `1px solid color-mix(in oklab, ${mod.severity === "danger" ? DANGER : WARN} 40%, transparent)`,
                      borderRadius: 6,
                      padding: "4px 8px",
                      fontSize: 12,
                      fontFamily: "var(--font-mono)",
                      cursor: "pointer",
                    }}
                  >
                    {activeLevels.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <p className="muted" style={{ margin: 0, fontSize: 12.5, lineHeight: 1.5 }}>{mod.does}</p>
              {active && currentLevel && (
                <div
                  style={{
                    fontSize: 12,
                    lineHeight: 1.5,
                    color: "var(--muted)",
                    padding: "4px 8px",
                    background: `color-mix(in oklab, ${mod.severity === "danger" ? DANGER : WARN} 6%, transparent)`,
                    borderRadius: 6,
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                  }}
                >
                  <span><b style={{ color: mod.severity === "danger" ? "var(--danger-soft)" : "var(--warn-soft)" }}>Included:</b> {currentLevel.includes}</span>
                  {currentLevel.costRange && currentLevel.costRange.max > 0 && (
                    <span style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: VOLT }}>
                      ${currentLevel.costRange.min}–{currentLevel.costRange.max}
                    </span>
                  )}
                </div>
              )}
              {active && (
                <div
                  style={{
                    border: `1px solid color-mix(in oklab, ${mod.severity === "danger" ? DANGER : WARN} 50%, transparent)`,
                    background: `color-mix(in oklab, ${mod.severity === "danger" ? DANGER : WARN} 10%, transparent)`,
                    borderRadius: 8,
                    padding: "8px 10px",
                    fontSize: 12,
                    lineHeight: 1.5,
                    color: mod.severity === "danger" ? "var(--danger-soft)" : "var(--warn-soft)",
                  }}
                >
                  <b>{mod.severity === "danger" ? p.dangerPrefix : p.cautionPrefix}</b> {mod.warning}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {activeMods.length > 0 && (
        <div
          style={{
            border: `1px solid color-mix(in oklab, ${DANGER} 40%, transparent)`,
            background: `color-mix(in oklab, ${DANGER} 8%, transparent)`,
            borderRadius: 11,
            padding: "12px 13px",
            display: "grid",
            gap: 8,
            fontSize: 13,
            lineHeight: 1.6,
            color: "var(--danger-soft)",
          }}
        >
          <b style={{ fontSize: 13.4 }}>{p.safetyTitle}</b>
          <p style={{ margin: 0 }}>{p.safetyBody}</p>
          <ul style={{ margin: "8px 0 0", paddingLeft: 20, fontSize: 12.5, lineHeight: 1.5 }}>
            {activeMods.map((mod) => (
              <li key={mod.id}>
                <b>{mod.label}:</b> {mod.warning}
              </li>
            ))}
          </ul>
        </div>
      )}
        </div>

        <div style={{ position: "sticky", top: 80, zIndex: 20, display: "grid", gap: 10 }}>
          <Scene
            animation="build-rig"
            bare
            label={p.sceneLabel}
            rig={rigSpec}
          />
        </div>
      </div>
    </div>
  );
}
