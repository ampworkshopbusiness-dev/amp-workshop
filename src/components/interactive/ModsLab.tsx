import { useMemo } from "react";
import { copy } from "../../data/copy";
import { MOD_LIST, MODS_STOCK } from "../../data/mods";
import { useLabField } from "../../lib/customer";
import { planMods, type ModsConfig } from "../../lib/modsModel";
import { Scene } from "../anim/Scene";
import { Slider } from "./LimitLab";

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

  const cfg = useMemo<ModsConfig>(
    () => ({
      base: {
        motorId: MODS_STOCK.motorId,
        controllerId: MODS_STOCK.controllerId,
        wheelId: MODS_STOCK.wheelId,
        frameId: MODS_STOCK.frameId,
        suspId: MODS_STOCK.suspId,
        effortId: MODS_STOCK.effortId,
        series: MODS_STOCK.series,
        ampHours: MODS_STOCK.ampHours,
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
    [shunt, weight, cooling, aero, field, battery, drivetrain],
  );

  const result = planMods(cfg);
  const activeMods = MOD_LIST.filter((m) => {
    const val = cfg[m.id as keyof typeof cfg];
    return typeof val === "number" && val > 0;
  });

  const reset = () => {
    setShunt(0);
    setWeight(0);
    setCooling(0);
    setAero(0);
    setField(0);
    setBattery(0);
    setDrivetrain(0);
  };

  return (
    <div style={{ display: "grid", gap: 20 }}>
      <div style={{ display: "grid", gap: 10 }}>
        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, letterSpacing: "0.02em" }}>{p.title}</h3>
        <p className="muted" style={{ margin: 0, fontSize: 13.5, lineHeight: 1.6 }}>{p.lede}</p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <span className="chip" style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em", background: `color-mix(in oklab, ${WARN} 15%, transparent)`, color: WARN }}>
            {p.hypothetical}
          </span>
        </div>
      </div>

      <div style={{ display: "grid", gap: 18, gridTemplateColumns: "1fr 320px", alignItems: "start" }}>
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
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12 }}>
                <b style={{ fontSize: 13.4 }}>{mod.label}</b>
                <span style={{ fontFamily: "var(--font-mono)", fontSize: 12.5, color: active ? (mod.severity === "danger" ? DANGER : WARN) : "var(--muted)" }}>
                  {val}
                  {mod.unit}
                </span>
              </div>
              <p className="muted" style={{ margin: 0, fontSize: 12.5, lineHeight: 1.5 }}>{mod.does}</p>
              <Slider
                label={mod.label}
                value={val}
                min={mod.min}
                max={mod.max}
                step={mod.step}
                unit={mod.unit}
                accent={mod.severity === "danger" ? DANGER : WARN}
                onChange={(v: number) => {
                  const setters: Record<string, (v: number) => void> = { shunt: setShunt, weight: setWeight, cooling: setCooling, aero: setAero, field: setField, battery: setBattery, drivetrain: setDrivetrain };
                  setters[mod.id]?.(v);
                }}
              />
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
            rig={{
              body: "moto",
              tireDiameterIn: 26,
              wattHours: 600,
              volts: 48,
              motorWatts: 750,
              travelMm: 80,
              rearTravelMm: 60,
              rearShock: true,
              controllerAmps: 25,
              shunt,
              cooling,
              aero,
              field,
              batteryCooling: battery,
              drivetrain,
            }}
          />
          <p className="muted" style={{ margin: 0, fontSize: 12, lineHeight: 1.5 }}>{p.sceneNote}</p>
        </div>
      </div>
    </div>
  );
}
