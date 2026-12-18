import { useMemo, useState, type CSSProperties } from "react";
import { copy } from "../../data/copy";
import { MOD_LIST, MODS_STOCK, type ModId } from "../../data/mods";
import { batteryPacks } from "../../data/builds";
import { useLabField } from "../../lib/customer";
import { planMods, type ModsConfig } from "../../lib/modsModel";
import { EMoto3D, type EMotoHighlight } from "../labs/EMoto3D";
import { usePrefs } from "../../lib/usePrefs";
import { LabResultCard } from "./LabConversion";
import { PartSelect, brandCount, packOption } from "./PartSelect";
import { ThrottleSticker } from "./ThrottleSticker";
import "../../styles/mods.css";

const bp = copy.labs.brandPick;

const p = copy.labs.mods;

const VOLT = "var(--volt)";
const WARN = "var(--warn)";
const DANGER = "var(--danger)";
const CYAN = "var(--cyan)";

/** Which part of the e-moto each mod acts on, so the bike lights up the thing being changed. */
const MOD_HIGHLIGHT: Record<ModId, EMotoHighlight> = {
  shunt: "controller",
  weight: "frame",
  cooling: "motor",
  aero: "frame",
  field: "motor",
  battery: "battery",
  drivetrain: "wheels",
};

/** The visible level name for a mod's current numeric value, e.g. 50 -> "Medium". */
function levelName(mod: ModId, value: number): string | null {
  const item = MOD_LIST.find((m) => m.id === mod);
  if (!item) return null;
  const level = item.levels.find((l) => l.value === value);
  return level ? level.label : null;
}

export function ModsLab() {
  const prefs = usePrefs();
  const [focusMod, setFocusMod] = useState<ModId | null>(null);
  /* The side sticker writes this field; the 3D preview below reads it for wheel spin and wind. */
  const [throttle] = useLabField("mods", "throttle", 0);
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

  const modState = { shunt, weight, cooling, aero };
  const activeStates: { key: ModId; label: string; value: string }[] = MOD_LIST.filter(
    (m) => modState[m.id as keyof typeof modState] > 0,
  ).map((m) => ({
    key: m.id,
    label: m.label,
    value: levelName(m.id, modState[m.id as keyof typeof modState]) ?? String(modState[m.id as keyof typeof modState]),
  }));
  const bothAeroWeight = weight > 0 && aero > 0;

  return (
    <div className="lab-stack mods-lab">
      <LabResultCard id="mods" results={resultCardData} visible={touched} />
      <header className="lab-head">
        <h3 className="lab-title">{p.title}</h3>
        <p className="muted lab-intro">{p.lede}</p>
        <div className="lab-sethead">
          <span className="chip lab-tag" style={{ background: `color-mix(in oklab, ${WARN} 15%, transparent)`, color: WARN }}>
            {p.hypothetical}
          </span>
        </div>
      </header>

      <div className="lab-side">
        <div className="lab-col">
          <div className="lab-modgrid">
        <div className="panel-flat lab-tile" style={{ "--lab-tone": VOLT } as CSSProperties}>
          <div className="lab-tile-label">{p.tiles.top}</div>
          <div className="lab-tile-value is-lead">
            {result.topMph.toFixed(1)} <span className="lab-tile-unit">mph</span>
          </div>
          <div className="lab-tile-note">
            {p.tiles.topNote} <b>{result.baseTopMph.toFixed(1)}</b>
          </div>
        </div>
        <div className="panel-flat lab-tile" style={{ "--lab-tone": CYAN } as CSSProperties}>
          <div className="lab-tile-label">{p.tiles.sustained}</div>
          <div className="lab-tile-value is-lead">
            {Math.round(result.sustainedW)} <span className="lab-tile-unit">W</span>
          </div>
          <div className="lab-tile-note">
            {p.tiles.sustainedNote} <b>{Math.round(result.baseSustainedW)}</b>
          </div>
        </div>
        <div className="panel-flat lab-tile" style={{ "--lab-tone": "var(--info)" } as CSSProperties}>
          <div className="lab-tile-label">{p.tiles.range}</div>
          <div className="lab-tile-value is-lead">
            {Math.round(result.rangeMiles)} <span className="lab-tile-unit">mi</span>
          </div>
          <div className="lab-tile-note">
            {p.tiles.rangeNote} <b>{Math.round(result.baseRangeMiles)}</b>
          </div>
        </div>
        <div className="panel-flat lab-tile" style={{ "--lab-tone": "var(--rose)" } as CSSProperties}>
          <div className="lab-tile-label">{p.tiles.launch}</div>
          <div className="lab-tile-value is-lead">
            {result.launchSec.toFixed(1)} <span className="lab-tile-unit">s</span>
          </div>
          <div className="lab-tile-note">
            {p.tiles.launchNote} <b>{result.baseLaunchSec.toFixed(1)}</b>
          </div>
        </div>
        {totalCostRange.max > 0 && (
          <div className="panel-flat lab-tile lab-tile-wide" style={{ "--lab-tone": VOLT } as CSSProperties}>
            <div className="lab-tile-label">Estimated mod cost (used/aftermarket)</div>
            <div className="lab-tile-value is-lead">
              ${totalCostRange.min}–{totalCostRange.max}
            </div>
            <div className="lab-tile-note">
              Total for {activeMods.length} active mod{activeMods.length !== 1 ? "s" : ""}
            </div>
          </div>
        )}
      </div>

      <div className="lab-group">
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

      <div className="lab-group">
        <div className="lab-sethead">
          <h3 className="lab-subtitle">{p.modsTitle}</h3>
          <button type="button" className="btn btn-ghost lab-miniact" onClick={reset}>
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
              className="lab-mod"
              style={{ "--lab-status": active ? (mod.severity === "danger" ? DANGER : WARN) : "var(--line-strong)", "--lab-ink": mod.severity === "danger" ? "var(--danger-soft)" : "var(--warn-soft)" } as CSSProperties}
            >
              <div className="lab-mod-head">
                <label className="lab-mod-toggle">
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={(e) => {
                      setFocusMod(mod.id);
                      if (e.target.checked) {
                        setter(activeLevels[0].value);
                      } else {
                        setter(offLevel.value);
                      }
                    }}
                  />
                  {mod.label}
                </label>
                {active && (
                  <select
                    value={selectedLevelId}
                    onChange={(e) => {
                      setFocusMod(mod.id);
                      const level = levels.find((l) => l.id === e.target.value);
                      if (level) setter(level.value);
                    }}
                    aria-label={`${mod.label} level`}
                    className="lab-mod-level"
                  >
                    {activeLevels.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <p className="muted lab-setnote">{mod.does}</p>
              {active && currentLevel && (
                <div className="lab-mod-levelrow">
                  <span><b>Included:</b> {currentLevel.includes}</span>
                  {currentLevel.costRange && currentLevel.costRange.max > 0 && (
                    <span className="lab-mod-cost">
                      ${currentLevel.costRange.min}–{currentLevel.costRange.max}
                    </span>
                  )}
                </div>
              )}
              {active && (
                <div className="lab-reading">
                  <b>{mod.severity === "danger" ? p.dangerPrefix : p.cautionPrefix}</b> {mod.warning}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {activeMods.length > 0 && (
        <div
          className="lab-reading"
          style={{ "--lab-status": DANGER, "--lab-ink": "var(--danger-soft)" } as CSSProperties}
        >
          <b>{p.safetyTitle}</b>
          <p>{p.safetyBody}</p>
          <ul>
            {activeMods.map((mod) => (
              <li key={mod.id}>
                <b>{mod.label}:</b> {mod.warning}
              </li>
            ))}
          </ul>
        </div>
      )}
        </div>

        <div className="lab-scenerail">
          <div className="panel-flat mods-emoto">
            <div className="mods-emoto-head">
              <span className="t-kicker">Live bike preview</span>
              {focusMod ? (
                <button type="button" className="btn btn-ghost lab-miniact is-try" onClick={() => setFocusMod(null)}>
                  Clear highlight
                </button>
              ) : null}
            </div>
            <div className="mods-preview-grid">
              <EMoto3D
                highlight={focusMod ? MOD_HIGHLIGHT[focusMod] : null}
                spin={Number(throttle) || 0}
                mods={modState}
                quality={prefs.quality}
                label={p.sceneLabel}
                className="emoto3d--mods"
              />
              <div className="mods-throttle-rail">
                <ThrottleSticker lab="mods" topMph={result.topMph} compact />
              </div>
            </div>
            <div className="mods-states" aria-live="polite">
              <span className="t-kicker mods-states-title">Shown on the bike</span>
              {activeStates.length === 0 ? (
                <span className="mods-state mods-state--off">Stock - no mods selected</span>
              ) : (
                <ul className="mods-state-list">
                  {activeStates.map((st) => (
                    <li key={st.key} className="mods-state">
                      <b>{st.label}:</b> {st.value}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {bothAeroWeight ? (
              <p className="muted lab-setnote mods-rule-note">
                Weight reduction removes the stock removable parts. The aero fairing is a separate added kit, so it
                stays on the stripped bike.
              </p>
            ) : null}
            <p className="muted lab-setnote">
              Drag the throttle grip to run the preview's wind and wheels. Hover a part on the bike, or switch a mod,
              to light up the part it changes.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
