import { lazy, Suspense, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  bikeColors,
  controllers,
  DEFAULT_BIKE_COLOR_ID,
  DEFAULT_TREAD_ID,
  frames,
  motorKits,
  sprocketChoices,
  stockSprocket,
  stockSprocketId,
  suspensions,
  tireTreads,
  wheelChoices,
  buildEstimates,
  batteryPacks,
  type BatteryPack,
} from "../../data/builds";
import { MemberBar, MemberLock } from "../money/MemberBar";
import { copy } from "../../data/copy";
import { useLabField } from "../../lib/customer";
import { packOf } from "../../data/packs";
import { planBuild, stockControllerOf, BUILD_DEFAULTS, type BuildIssue, type BuildChoices } from "../../lib/buildModel";
import { Slider, Tiles } from "./LimitLab";
import { useEntitlement } from "../money/PremiumGate";
import { motorFinish, controllerFinish } from "../labs/emotoBuild";
import { rich } from "../ui/Rich";
import { Prose } from "../ui/Prose";
import { Roll } from "../ui/Roll";
import { LabResultCard } from "./LabConversion";
import { ThrottleSticker } from "./ThrottleSticker";
import { EMoto3D, type EMotoHighlight } from "../labs/EMoto3D";
import { FEATURES } from "../../config/features";
import { usePrefs } from "../../lib/usePrefs";
import { PartCompare, PartDetails } from "./PartSelect";
import { Drawer } from "../ui/Drawer";
import { slotKey, slotLabel, useSavedBuildSlots } from "../../lib/savedBuild";
import { decodeBuild, encodeBuild } from "../../lib/buildShare";
import {
  batteryCases,
  brakeSets,
  valvings,
  COSMETIC_KEYS,
  COSMETIC_LISTS,
  forkPlates,
  headlights,
  lensColors,
  plateDesigns,
  resolveCosmetics,
  seatCovers,
  type Cosmetics,
} from "../../data/cosmetics";
import { BuildDeck } from "./BuildDeck";
import { SkinShop } from "./SkinShop";
import { ownsSkin, useWallet } from "../../lib/wallet";

const VOLT = "var(--volt)";
const WARN = "var(--warn)";
const DANGER = "var(--danger)";
const BLUE = "var(--info)";
const CYAN = "var(--cyan)";
const FRAME = "var(--line-strong)";

/** Brand finish hex from the shared model, shown as a swatch beside the part label. */
const hexOf = (n: number) => `#${n.toString(16).padStart(6, "0")}`;

const RideYourSetup = lazy(() => import("../../ride/RideYourSetup"));

const p = copy.labs.build.panel;
const bp = copy.labs.brandPick;
/* The long current explanation from the limits lab: battery current vs phase current. */
const limitPanel = copy.labs.limits.panel;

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
/**
 * A parts picker: pick first, read more only if needed.
 *
 * Native `<select>`, because a phone gives it a real picker sheet, working keyboard
 * behaviour and a screen-reader announcement for free. The visible rows under it carry
 * only what a buyer compares (price, watts, amps, volts, weight); the long note and
 * explanation live in a sibling "More details" disclosure so opening it never changes
 * the selected part. Compatibility warnings stay outside this component, always shown.
 */
/**
 * A row of finishes to tap. Free ones are plain buttons; members-only ones wear the gold
 * lock and open the membership page, so nothing on the list is a dead end.
 */
function LookPick({
  label,
  hint,
  items,
  value,
  unlocked,
  onPick,
}: {
  label: string;
  hint: string;
  items: { id: string; label: string; member?: boolean }[];
  value: string;
  unlocked: boolean;
  onPick: (id: string) => void;
}) {
  return (
    <fieldset className="look-pick">
      <legend className="lab-fieldgroup-label">{label}</legend>
      <p className="look-pick-hint">{hint}</p>
      <div className="look-pick-row">
        {items.map((o) =>
          o.member && !unlocked ? (
            <Link key={o.id} to="/passes" className="look-chip is-member" aria-label={`${o.label}, ${copy.labs.build.panel.looks.memberTail}`}>
              <MemberLock size={13} />
              {o.label}
            </Link>
          ) : (
            <button key={o.id} type="button" className="look-chip" aria-pressed={o.id === value} onClick={() => onPick(o.id)}>
              {o.label}
            </button>
          ),
        )}
      </div>
    </fieldset>
  );
}

function Pick({
  label,
  items,
  value,
  onPick,
  spec,
  rows,
  note,
  hint,
  details,
  meta,
  accent = VOLT,
  brandColor,
}: {
  label: string;
  items: { id: string; label: string; priceUsd?: number; itemColor?: string; disabled?: boolean }[];
  value: string;
  onPick: (id: string) => void;
  spec?: string;
  rows?: { label: string; value: string }[];
  note?: string;
  hint?: string;
  details?: ReactNode;
  /** Top-right figure for filters, e.g. "All 35 motors". */
  meta?: string;
  accent?: string;
  /** Brand finish of the chosen part, drawn as a swatch beside the label. */
  brandColor?: number;
}) {
  const chosen = items.find((i) => i.id === value);
  const selectId = useId();
  const hasMore = !!(note || hint || details);
  return (
    <div className="lab-fieldgroup">
      <div className="lab-slider-top">
        <label htmlFor={selectId} className="t-kicker lab-fieldgroup-label">
          {brandColor !== undefined ? (
            <span
              aria-hidden
              style={{
                display: "inline-block",
                width: 8,
                height: 8,
                borderRadius: 2,
                marginRight: 6,
                verticalAlign: "middle",
                background: hexOf(brandColor),
              }}
            />
          ) : null}
          {label}
        </label>
        {meta ? (
          <span className="lab-slider-unit lab-fieldgroup-meta">{meta}</span>
        ) : chosen?.priceUsd !== undefined ? (
          <span className="lab-slider-unit" style={{ color: accent }}>
            ${chosen.priceUsd.toLocaleString("en-US")}
          </span>
        ) : null}
      </div>
      <select
        id={selectId}
        value={value}
        onChange={(ev) => onPick(ev.target.value)}
        className="lab-select"
        style={{ "--lab-accent": accent, color: chosen?.itemColor || undefined } as CSSProperties}
      >
        {items.map((i) => (
          <option key={i.id} value={i.id} disabled={i.disabled} style={{ color: i.itemColor || "var(--text)" }}>
            {i.label}
            {i.priceUsd !== undefined ? ` - $${i.priceUsd.toLocaleString("en-US")}` : ""}
          </option>
        ))}
      </select>
      {rows && rows.length > 0 ? <PartCompare rows={rows} /> : null}
      {spec && <span className="lab-spec">{spec}</span>}
      {hasMore && (
        <PartDetails>
          {note ? <span className="lab-itemnote">{rich(note)}</span> : null}
          {hint ? <span className="lab-slider-hint">{hint}</span> : null}
          {details}
        </PartDetails>
      )}
    </div>
  );
}

/**
 * Battery picker: brand first, then a compatible pack, then a confirm step.
 *
 * The closed row is the one choice the build carries: brand and pack together. The list
 * opens again only when the rider presses Change, so a passing tap cannot drop a pack.
 * A brand with a single pack skips the pack list and lands on its confirm step.
 */
function BatteryPicker({
  pack,
  spec,
  priceText,
  packs,
  ctrlVoltMax,
  ctrlLabel,
  onConfirm,
}: {
  pack: BatteryPack | null;
  spec: string;
  priceText: string;
  packs: BatteryPack[];
  ctrlVoltMax: number;
  ctrlLabel: string;
  onConfirm: (pack: BatteryPack) => void;
}) {
  const t = p.batteryPick;
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<"brand" | "pack" | "confirm">("brand");
  const [brand, setBrand] = useState("");
  const [pendingId, setPendingId] = useState("");
  const fullVolts = (b: BatteryPack) => b.series * buildEstimates.cellFullVolts;
  const fits = (b: BatteryPack) => fullVolts(b) <= ctrlVoltMax + 0.05;
  const wh = (b: BatteryPack) => Math.round(b.series * buildEstimates.cellNomVolts * b.ampHours);
  const brands = Array.from(new Set(packs.map((b) => b.brand)));
  const brandPacks = packs.filter((b) => b.brand === brand);
  const pending = packs.find((b) => b.id === pendingId) ?? null;
  const pendingOk = !!pending && fits(pending);

  const openPicker = () => {
    setBrand("");
    setPendingId("");
    setStep("brand");
    setOpen(true);
  };
  const closePicker = () => {
    setOpen(false);
    setStep("brand");
    setBrand("");
    setPendingId("");
  };
  const chooseBrand = (b: string) => {
    setBrand(b);
    const list = packs.filter((x) => x.brand === b);
    if (list.length === 1) {
      setPendingId(list[0].id);
      setStep("confirm");
    } else {
      setPendingId("");
      setStep("pack");
    }
  };
  const confirm = () => {
    if (!pending || !pendingOk) return;
    onConfirm(pending);
    closePicker();
  };

  if (!open) {
    return (
      <div className="lab-fieldgroup lab-battery">
        <div className="lab-slider-top">
          <span className="t-kicker lab-fieldgroup-label">{t.label}</span>
          {priceText ? <span className="lab-slider-unit">{priceText}</span> : null}
        </div>
        <div className="lab-battery-row">
          <div className="lab-battery-choice">
            <b>{pack ? `${pack.brand} ${pack.model}` : t.noneTitle}</b>
            <span className="lab-spec">{spec}</span>
          </div>
          <button type="button" className="btn btn-ghost lab-miniact" onClick={openPicker}>
            {pack ? t.changeCta : t.pickCta}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="lab-fieldgroup lab-battery is-open">
      <div className="lab-slider-top">
        <span className="t-kicker lab-fieldgroup-label">{t.label}</span>
        <button type="button" className="btn btn-ghost lab-miniact" onClick={closePicker}>
          {t.closeCta}
        </button>
      </div>
      <div className="lab-battery-panel" role="group" aria-label={t.label}>
        {step === "brand" ? (
          <>
            <p className="lab-battery-step">{t.brandStep}</p>
            <div className="lab-battery-grid">
              {brands.map((b) => {
                const list = packs.filter((x) => x.brand === b);
                const fit = list.filter(fits).length;
                return (
                  <button key={b} type="button" className="lab-battery-opt" onClick={() => chooseBrand(b)}>
                    <b>{b}</b>
                    <span className="lab-spec">{`${fit}${t.fitMid}${list.length}${t.fitTail}`}</span>
                  </button>
                );
              })}
            </div>
            <p className="muted lab-setnote">{t.fitNote}</p>
          </>
        ) : null}
        {step === "pack" ? (
          <>
            <p className="lab-battery-step">
              {t.packStep} <b>{brand}</b>
            </p>
            <div className="lab-battery-list">
              {brandPacks.map((b) =>
                fits(b) ? (
                  <button
                    key={b.id}
                    type="button"
                    className="lab-battery-opt"
                    onClick={() => {
                      setPendingId(b.id);
                      setStep("confirm");
                    }}
                  >
                    <b>{b.model}</b>
                    <span className="lab-spec">{`${b.voltsLabel} · ${b.ampHours}Ah · ${wh(b)}Wh`}</span>
                  </button>
                ) : (
                  <div key={b.id} className="lab-battery-opt is-off" aria-disabled="true">
                    <b>{b.model}</b>
                    <span className="lab-spec">{`${b.voltsLabel} · ${b.ampHours}Ah · ${t.needsBefore}${Math.ceil(fullVolts(b))}${t.needsTail}`}</span>
                  </div>
                ),
              )}
            </div>
            {brandPacks.every((b) => !fits(b)) ? (
              <p className="muted lab-setnote">{`${t.noneFitBefore}${ctrlLabel}${t.noneFitAfter}${ctrlVoltMax}${t.noneFitTail}`}</p>
            ) : null}
            <div className="lab-battery-actions">
              <button type="button" className="btn btn-ghost lab-miniact" onClick={() => setStep("brand")}>
                {t.backCta}
              </button>
            </div>
          </>
        ) : null}
        {step === "confirm" ? (
          <>
            <p className="lab-battery-step">{t.confirmStep}</p>
            {pending ? (
              <div className="lab-battery-confirm">
                <b>{`${pending.brand} ${pending.model}`}</b>
                <span className="lab-spec">{`${pending.voltsLabel} · ${pending.ampHours}Ah · ${wh(pending)}Wh`}</span>
                {pendingOk ? (
                  <span className="muted lab-itemnote">{rich(pending.note)}</span>
                ) : (
                  <span className="muted lab-setnote">{`${t.needsBefore}${Math.ceil(fullVolts(pending))}${t.needsTail}. ${t.currentCtrl}${ctrlLabel} (${ctrlVoltMax}V).`}</span>
                )}
                {pendingOk ? <span className="muted lab-setnote">{t.confirmNote}</span> : null}
              </div>
            ) : null}
            <div className="lab-battery-actions">
              <button
                type="button"
                className="btn btn-ghost lab-miniact"
                onClick={() => setStep(brandPacks.length === 1 ? "brand" : "pack")}
              >
                {t.backCta}
              </button>
              <button type="button" className="btn btn-primary lab-miniact" disabled={!pendingOk} onClick={confirm}>
                {t.confirmCta}
              </button>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Interactive part legend. The same chips name the colours on the 3D bike and act
 * as a highlight switch: pressing one lights that part up on the e-moto, pressing
 * it again clears the highlight. Buttons with aria-pressed so it is usable from
 * the keyboard and never relies on colour alone.
 */
function RigLegend({
  active,
  onPick,
}: {
  active: EMotoHighlight;
  onPick: (next: EMotoHighlight) => void;
}) {
  const l = p.legend;
  const chips: { id: Exclude<EMotoHighlight, null>; c: string; t: string }[] = [
    { id: "frame", c: FRAME, t: l.frame },
    { id: "motor", c: VOLT, t: l.motor },
    { id: "battery", c: "var(--info)", t: l.pack },
    { id: "suspension", c: CYAN, t: l.suspension },
    { id: "controller", c: "var(--rose)", t: l.controller },
    { id: "wheels", c: "var(--art-3)", t: l.tire },
  ];
  return (
    <div className="lab-legend" role="group" aria-label="Light up a part on the 3D bike">
      {chips.map((chip) => {
        const on = active === chip.id;
        return (
          <button
            key={chip.t}
            type="button"
            className={`chip lab-legend-chip${on ? " is-on" : ""}`}
            aria-pressed={on}
            title={on ? "Show every part" : `Light up the ${chip.t.toLowerCase()}`}
            onClick={() => onPick(on ? null : chip.id)}
          >
            <span aria-hidden className="lab-legend-swatch" style={{ "--lab-swatch": chip.c } as CSSProperties} />
            {chip.t}
          </button>
        );
      })}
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
    { l: p.tiles.range, v: Math.round(range).toString(), unit: p.milesUnit, note: `${p.tiles.rangeNote} · ${p.tiles.throttleOnlyNote}`, tone: range < 8 ? DANGER : range < 20 ? WARN : VOLT },
    { l: p.tiles.top, v: top.toFixed(1), unit: p.speedUnit, note: p.tiles.topNote, tone: "var(--text)" },
    { l: p.tiles.time, v: hours.toFixed(1), unit: p.hoursUnit, note: `${p.tiles.timeNoteBefore}${Math.round(cruiseMph)}${p.tiles.timeNoteAfter}`, tone: BLUE },
    { l: p.tiles.cost, v: `$${cost.toLocaleString("en-US")}`, unit: "", note: p.tiles.costNote, tone: CYAN },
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
          <div className="lab-tile-note">{t.note}</div>
        </div>
      ))}
    </div>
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
    case "rough":
      return { lead: s.roughLead, body: s.roughBody, figures: `${s.roughFig} ${n[1]} mph` };
  }
}

export function BuildLab() {
  const prefs = usePrefs();
  const savedSlots = useSavedBuildSlots();
  const { unlocked, loading: checkingMember } = useEntitlement();
  const [rigHighlight, setRigHighlight] = useState<EMotoHighlight>(null);
  /* The ride always launches the exact choices object on screen; a saved slot launches its
     own snapshot, so picking Build 2 never loads whichever build was edited last. */
  const [ridingChoices, setRidingChoices] = useState<BuildChoices | null>(null);
  const [, setSlot1] = useLabField("buildSaved", "slot1", "");
  const [, setSlot2] = useLabField("buildSaved", "slot2", "");
  const [, setSlot3] = useLabField("buildSaved", "slot3", "");
  const [, setSlot4] = useLabField("buildSaved", "slot4", "");
  const slotSetters = [setSlot1, setSlot2, setSlot3, setSlot4];
  const [motorId, setMotorId] = useLabField("build", "motorId", BUILD_DEFAULTS.motorId);
  const [controllerId, setControllerId] = useLabField("build", "controllerId", BUILD_DEFAULTS.controllerId);
  const [wheelId, setWheelId] = useLabField("build", "wheelId", BUILD_DEFAULTS.wheelId);
  const [frontWheelId, setFrontWheelId] = useLabField("build", "frontWheelId", BUILD_DEFAULTS.frontWheelId ?? "");
  const [frameId, setFrameId] = useLabField("build", "frameId", "dirt");
  const [treadId, setTreadId] = useLabField("build", "treadId", DEFAULT_TREAD_ID);
  const [colorId, setColorId] = useLabField("build", "colorId", DEFAULT_BIKE_COLOR_ID);
  /* Looks-only parts. Stored one field each, like every other pick. */
  const [lightId, setLightId] = useLabField("build", "lightId", headlights[0].id);
  const [lensId, setLensId] = useLabField("build", "lensId", lensColors[0].id);
  const [plateId, setPlateId] = useLabField("build", "plateId", forkPlates[0].id);
  const [plateDesignId, setPlateDesignId] = useLabField("build", "plateDesignId", plateDesigns[0].id);
  const [seatId, setSeatId] = useLabField("build", "seatId", seatCovers[0].id);
  const [caseId, setCaseId] = useLabField("build", "caseId", batteryCases[0].id);
  const [brakeId, setBrakeId] = useLabField("build", "brakeId", brakeSets[0].id);
  const [valvingId, setValvingId] = useLabField("build", "valvingId", valvings[0].id);
  const [skinId, setSkinId] = useLabField("build", "skinId", "");
  const wallet = useWallet();
  const skinEff = ownsSkin(wallet, skinId) ? skinId : "";
  const setLook: Record<keyof Cosmetics, (id: string) => void> = {
    lightId: setLightId,
    lensId: setLensId,
    plateId: setPlateId,
    plateDesignId: setPlateDesignId,
    seatId: setSeatId,
    caseId: setCaseId,
    brakeId: setBrakeId,
    valvingId: setValvingId,
  };
  const looks = useMemo(
    () => resolveCosmetics({ lightId, lensId, plateId, plateDesignId, seatId, caseId, brakeId, valvingId }, unlocked),
    [lightId, lensId, plateId, plateDesignId, seatId, caseId, brakeId, valvingId, unlocked],
  );
  const [suspId, setSuspId] = useLabField("build", "suspId", BUILD_DEFAULTS.suspId);
  const [sprocketId, setSprocketId] = useLabField("build", "sprocketId", BUILD_DEFAULTS.sprocketId ?? "");
  const [series, setSeries] = useLabField("build", "series", BUILD_DEFAULTS.series);
  const [ampHours, setAmpHours] = useLabField("build", "ampHours", BUILD_DEFAULTS.ampHours);
  const [batteryId, setBatteryId] = useLabField("build", "batteryId", BUILD_DEFAULTS.batteryId ?? "");
  const [fansOn, setFansOn] = useLabField("build", "fans", 0);
  const [cruiseMph, setCruiseMph] = useLabField("build", "cruiseMph", BUILD_DEFAULTS.cruiseMph);
  const [weightLb, setWeightLb] = useLabField("build", "weightLb", BUILD_DEFAULTS.weightLb);
  const [budgetUsd, setBudgetUsd] = useLabField("build", "budgetUsd", BUILD_DEFAULTS.budgetUsd);
  const [motorBrandFilter, setMotorBrandFilter] = useState("");
  const [controllerBrandFilter, setControllerBrandFilter] = useState("");
  const [shareOpen, setShareOpen] = useState(false);
  const [shareStatus, setShareStatus] = useState<"" | "copied" | "failed">("");
  const [sharedLoaded, setSharedLoaded] = useState(false);
  const shareInputRef = useRef<HTMLInputElement | null>(null);

  /* A build link carries every part choice in its query string. Opening one fills the lab
     with that build, the same way a saved slot does, and never overwrites the saved slots. */
  useEffect(() => {
    const shared = decodeBuild(new URLSearchParams(window.location.search).get("b"));
    if (!shared) return;
    setMotorId(shared.motorId);
    setControllerId(shared.controllerId);
    setWheelId(shared.wheelId);
    setFrontWheelId(shared.frontWheelId ?? "");
    setSuspId(shared.suspId);
    setSprocketId(shared.sprocketId ?? "");
    setBatteryId(shared.batteryId ?? "");
    setTreadId(shared.treadId);
    setColorId(shared.colorId);
    for (const k of COSMETIC_KEYS) setLook[k](shared[k]);
    setSeries(shared.series);
    setAmpHours(shared.ampHours);
    setCruiseMph(shared.cruiseMph);
    setWeightLb(shared.weightLb);
    setBudgetUsd(shared.budgetUsd);
    setSharedLoaded(true);
    // Run once on open: the link describes the build the page was opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Back from the course's Google sign-in: reopen the ride with the build that was left here. */
  useEffect(() => {
    if (checkingMember) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("ride") !== "course") return;
    url.searchParams.delete("ride");
    window.history.replaceState(window.history.state, "", url);
    setRidingChoices(choices);
    // Runs once, when the membership answer (which decides the finishes) is in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkingMember]);

  useEffect(() => {
    if (!shareOpen) return;
    shareInputRef.current?.focus();
    const onShareKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeShare();
    };
    window.addEventListener("keydown", onShareKey);
    return () => window.removeEventListener("keydown", onShareKey);
  }, [shareOpen]);

  /* Frame colour is a member entitlement: non-members see a locked state and the bike
     renders and saves with the default finish. Frame paint stays separate from the
     component brand finishes, which follow the hardware. */
  const colorEff = unlocked ? colorId : DEFAULT_BIKE_COLOR_ID;
  /* An old save may still name a retired frame. Show the notice and use the dirt frame;
     the stored record is left as it was until the rider saves. */
  const retiredFrame = frameId !== "dirt" ? frames.find((f) => f.id === frameId) : null;

  /* One exact BuildChoices object feeds the plan, the 3D preview and the ride. */
  const choices = useMemo<BuildChoices>(
    () => ({
      motorId,
      controllerId,
      wheelId,
      frontWheelId: frontWheelId || null,
      frameId: "dirt",
      suspId,
      sprocketId: sprocketId || null,
      batteryId: batteryId || null,
      treadId,
      colorId: colorEff,
      series,
      ampHours,
      cruiseMph,
      weightLb,
      budgetUsd,
      skinId: skinEff,
      ...looks,
    }),
    [motorId, controllerId, wheelId, frontWheelId, suspId, sprocketId, batteryId, treadId, colorEff, looks, skinEff, series, ampHours, cruiseMph, weightLb, budgetUsd],
  );
  const plan = useMemo(() => planBuild(choices), [choices]);

  const kit = plan.kit;
  const ctrl = plan.ctrl;
  const cr = plan.cruise;
  const over = plan.cost.overUsd;
  const motorBrand = kit.brand;
  const controllerBrand = ctrl.brand;
  const chosenPack = batteryPacks.find((b) => b.id === batteryId) ?? null;
  const batterySpec = chosenPack
    ? `${chosenPack.voltsLabel} · ${chosenPack.series}S · ${chosenPack.ampHours}Ah · ${Math.round(plan.pack.wattHours)}Wh`
    : `Hand-sized · ${packOf(series).size.volts}V · ${series}S · ${ampHours.toFixed(1)}Ah · ${Math.round(plan.pack.wattHours)}Wh`;
  const batteryPrice = chosenPack
    ? chosenPack.priceUsd !== null
      ? `$${chosenPack.priceUsd.toLocaleString("en-US")}`
      : p.batteryPick.quoteShort
    : `$${Math.round(plan.pack.priceUsd).toLocaleString("en-US")}`;
  /* The pack choice is stored as the exact brand and pack, with its series and capacity
     so the physics, preview and ride read the same numbers. */
  const pickBattery = (b: BatteryPack) => {
    setBatteryId(b.id);
    setSeries(b.series);
    setAmpHours(b.ampHours);
    setRigHighlight("battery");
  };

  const reset = () => {
    setMotorId(BUILD_DEFAULTS.motorId);
    setControllerId(BUILD_DEFAULTS.controllerId);
    setWheelId(BUILD_DEFAULTS.wheelId);
    setFrontWheelId(BUILD_DEFAULTS.frontWheelId ?? "");
    setFrameId("dirt");
    setTreadId(DEFAULT_TREAD_ID);
    setColorId(DEFAULT_BIKE_COLOR_ID);
    for (const k of COSMETIC_KEYS) setLook[k](COSMETIC_LISTS[k][0].id);
    setSuspId(BUILD_DEFAULTS.suspId);
    setSprocketId(BUILD_DEFAULTS.sprocketId ?? "");
    setSeries(BUILD_DEFAULTS.series);
    setAmpHours(BUILD_DEFAULTS.ampHours);
    setBatteryId(BUILD_DEFAULTS.batteryId ?? "");
    setFansOn(0);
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
    setRigHighlight("motor");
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
      frameId !== "dirt" ||
      treadId !== DEFAULT_TREAD_ID ||
      colorId !== DEFAULT_BIKE_COLOR_ID ||
      suspId !== BUILD_DEFAULTS.suspId ||
      sprocketId !== (BUILD_DEFAULTS.sprocketId ?? "") ||
      series !== BUILD_DEFAULTS.series ||
      ampHours !== BUILD_DEFAULTS.ampHours ||
      batteryId !== (BUILD_DEFAULTS.batteryId ?? "") ||
      cruiseMph !== BUILD_DEFAULTS.cruiseMph ||
      weightLb !== BUILD_DEFAULTS.weightLb ||
      budgetUsd !== BUILD_DEFAULTS.budgetUsd
    );
  }, [motorId, controllerId, wheelId, frontWheelId, frameId, treadId, colorId, suspId, sprocketId, batteryId, series, ampHours, cruiseMph, weightLb, budgetUsd]);

  const saveCurrentBuild = () => {
    /* Fill the first free slot; when all four are taken, replace the oldest snapshot. */
    let id = "";
    for (let i = 0; i < 4; i++) {
      const key = slotKey(i);
      if (!savedSlots.some((s) => s.slot === key)) {
        id = key;
        break;
      }
    }
    if (!id) id = [...savedSlots].sort((a, b) => a.savedAt - b.savedAt)[0]?.slot ?? slotKey(0);
    const index = Number(id.replace("slot", "")) - 1;
    slotSetters[index]?.(JSON.stringify({ at: Date.now(), choices }));
  };
  const deleteSlot = (slot: string) => {
    const index = Number(slot.replace("slot", "")) - 1;
    slotSetters[index]?.("");
  };
  const shareUrl = useMemo(() => {
    if (typeof window === "undefined") return "";
    return window.location.origin + "/labs/?lab=build&b=" + encodeBuild(choices);
  }, [choices]);
  const closeShare = () => {
    setShareOpen(false);
    setShareStatus("");
  };
  const copyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setShareStatus("copied");
    } catch {
      const field = shareInputRef.current;
      if (field) {
        field.focus();
        field.select();
      }
      let ok = false;
      try {
        ok = document.execCommand("copy");
      } catch {
        ok = false;
      }
      setShareStatus(ok ? "copied" : "failed");
    }
  };
  const nativeShare = async () => {
    try {
      await navigator.share({ title: document.title, url: shareUrl });
    } catch {
      /* the reader closed the share sheet */
    }
  };
  const canNativeShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  const resultCardData = useMemo(() => {
    return [
      { label: "Top speed", value: plan.top.topMph.toFixed(1), unit: "mph" },
      { label: "Range", value: Math.round(cr.rangeMiles).toString(), unit: "mi" },
      { label: "Cruise", value: cr.mph.toFixed(0), unit: "mph" },
      { label: "Total cost", value: `$${Math.round(plan.cost.totalUsd)}` },
    ];
  }, [plan, cr]);

  /*
   * The lab's own scene and the floating grip draw from this one object, so a picked tire or a
   * mid-drive cannot show up in the big picture and be missing from the small one.
   */
  /*
   * The grip in the floating sticker writes this same field, and the drawing below is what it
   * drives: the wheels and the scrolling road roll on the twist, so the demo lives on the bike the
   * reader actually built instead of on a second picture beside it.
   */
  const [throttle] = useLabField("build", "throttle", 0);

  return (
    <>
    <div className="build-wrap">
      <div className="panel lab-plate build-plate">
      <LabResultCard id="build" results={resultCardData} visible={touched} />
      <header className="lab-head">
        <div className="lab-head-row">
          <h2 className="t-h3">{p.h2}</h2>
          <span className="chip" style={{ color: WARN, borderColor: `color-mix(in oklab, ${WARN} 45%, transparent)` }}>
            {p.chip}
          </span>
          {sharedLoaded ? <span className="chip build-shared-chip" role="status">{p.share.loaded}</span> : null}
          <span className="t-meta">
            {p.asOfBefore}
            {buildEstimates.asOf}
          </span>
        </div>
      </header>

      {retiredFrame ? (
        <div className="lab-reading" role="note">
          <span>
            {p.retiredFrameBefore}
            <b>{retiredFrame.label}</b>
            {p.retiredFrameAfter}
          </span>
        </div>
      ) : null}

      <Headline range={cr.rangeMiles} top={plan.top.topMph} hours={cr.hours} cost={plan.cost.totalUsd} cruiseMph={cr.mph} />
      <BuildDeck pack={plan.pack} kit={kit} ctrl={ctrl} peakW={plan.top.peakPowerW} />

      <div className="lab-grid build-grid">
      <aside className="build-rail" aria-label="Throttle and ride">
        <ThrottleSticker lab="build" topMph={plan.top.topMph} compact />
        {FEATURES.rideYourSetup ? (
          <div className="build-ride">
            <button type="button" className="btn btn-primary build-ride-btn" onClick={() => setRidingChoices(choices)}>
              Try out your bike
            </button>
            <p className="muted build-ride-note">Simulation prototype - not real riding guidance.</p>
            <div className="build-saves">
              <button type="button" className="btn btn-ghost build-save-btn" onClick={saveCurrentBuild}>
                Save this build
              </button>
              {savedSlots.length ? (
                <ul className="build-save-list" aria-label="Saved builds">
                  {savedSlots.map((s) => (
                    <li key={s.slot} className="build-save-row">
                      <button
                        type="button"
                        className="build-save-load"
                        onClick={() => setRidingChoices(s.build.choices)}
                        title={`Ride ${s.build.summary}`}
                      >
                        <b>{slotLabel(s.slot)}</b> · {s.build.summary}
                      </button>
                      <button
                        type="button"
                        className="build-save-del"
                        aria-label={`Delete ${slotLabel(s.slot)}`}
                        onClick={() => deleteSlot(s.slot)}
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted build-ride-note">Save up to four builds and ride any one of them.</p>
              )}
            </div>
          </div>
        ) : null}
        <button type="button" className="btn btn-ghost build-save-btn" onClick={() => setShareOpen(true)}>
          {p.share.cta}
        </button>
      </aside>
        <div className="build-stage">
          <div className="panel-flat lab-rigbox build-rigbox">
            <div className="lab-well-title">{p.rigTitle}</div>
            <EMoto3D
              highlight={rigHighlight}
              spin={Number(throttle) || 0}
              quality={prefs.quality}
              label={p.rigLabel}
              choices={choices}
              mods={{ cooling: fansOn > 0 ? 1 : 0 }}
            />
            <RigLegend active={rigHighlight} onPick={setRigHighlight} />
          </div>
        </div>
        <div className="build-parts lab-col">
          <Drawer title={p.groups.motor} value={`${kit.brand} ${kit.watts.toLocaleString("en-US")} W`} open>
            {/* Motor brand filter and motor share one row on a laptop so both stay above the fold. */}
            <div className="lab-pick-pair">
            <Pick
              label={bp.motorLabel}
              items={[{ id: "", label: bp.all }, ...Array.from(new Set(motorKits.map((k) => k.brand))).map((x) => ({ id: x, label: x }))]}
              value={motorBrandFilter}
              onPick={setMotorBrandFilter}
              accent={VOLT}
              meta={brandCount(motorBrandFilter, motorKits.filter((k) => k.brand === motorBrandFilter).length, motorKits.length, bp.motors)}
              hint={brandHint(bp.motors)}
            />
            <Pick
              label={p.pickers.motor}
              items={motorKits.filter((k) => !motorBrandFilter || k.brand === motorBrandFilter).map((k) => ({ id: k.id, label: `${k.kind === "mid" ? "Mid drive" : "Hub"} · ${k.watts}W`, priceUsd: k.priceUsd }))}
              value={motorId}
              onPick={pickMotor}
              brandColor={motorBrand ? motorFinish(motorBrand, kit.kind) : undefined}
              rows={[
                { label: "Watts", value: `${kit.watts.toLocaleString("en-US")}W` },
                { label: "KV", value: `${kit.kv} kv` },
                { label: "Added weight", value: `${kit.addedWeightLb} lb` },
                { label: "Wound for", value: `${packOf(kit.sMin).size.volts}–${packOf(kit.sMax).size.volts}${p.motorWoundTail}` },
              ]}
              note={kit.note}
              hint={p.kitHint}
            />
            </div>
          </Drawer>

          <Drawer title={p.groups.power} value={chosenPack ? `${chosenPack.voltsLabel} ${chosenPack.ampHours}Ah` : undefined}>
            {/* Controller brand filter and box share one row; pack and phase current stay visible. */}
            <div className="lab-pick-pair">
            <Pick
              label={bp.controllerLabel}
              items={[{ id: "", label: bp.all }, ...Array.from(new Set(controllers.map((c) => c.brand))).map((x) => ({ id: x, label: x }))]}
              value={controllerBrandFilter}
              onPick={setControllerBrandFilter}
              accent={BLUE}
              meta={brandCount(controllerBrandFilter, controllers.filter((c) => c.brand === controllerBrandFilter).length, controllers.length, bp.controllers)}
              hint={brandHint(bp.controllers)}
            />
            <Pick
              label={p.pickers.controller}
              items={controllers.filter((c) => !controllerBrandFilter || c.brand === controllerBrandFilter).map((c) => ({ id: c.id, label: `${c.brand} ${c.model}`, priceUsd: c.priceUsd }))}
              value={controllerId}
              brandColor={controllerBrand ? controllerFinish(controllerBrand) : undefined}
              onPick={(id) => {
                setControllerId(id);
                setRigHighlight("controller");
              }}
              accent={BLUE}
              rows={[
                { label: "From pack", value: `${ctrl.batteryAmps}A` },
                { label: "At windings", value: `${ctrl.phaseAmps}A` },
                { label: "Rated to", value: `${ctrl.voltMax}${p.ctrlVoltTail}` },
                {
                  label: "Limiter",
                  value: ctrl.limiterMph > 0 ? `${ctrl.limiterMph}${p.kitLimiterTail}` : p.kitNoLimiter,
                },
                ...(ctrl.app ? [{ label: "App", value: p.ctrlApp }] : []),
              ]}
              note={ctrl.note}
              hint={p.ctrlHint}
              details={
                <div className="lab-more-block">
                  <p className="lab-more-p">
                    <b>{limitPanel.battLabel}:</b> {limitPanel.battHint}
                  </p>
                  <p className="lab-more-p">
                    <b>{limitPanel.phaseLabel}:</b> {limitPanel.phaseHint}
                  </p>
                </div>
              }
            />
            </div>
            <BatteryPicker
              pack={chosenPack}
              spec={batterySpec}
              priceText={batteryPrice}
              packs={batteryPacks}
              ctrlVoltMax={ctrl.voltMax}
              ctrlLabel={`${ctrl.brand} ${ctrl.model}`}
              onConfirm={pickBattery}
            />
            <div className="lab-fieldgroup lab-fans">
              <div className="lab-slider-top">
                <span className="t-kicker lab-fieldgroup-label">{p.batteryPick.fansLabel}</span>
              </div>
              <div className="lab-battery-row">
                <span className="muted lab-setnote">{p.batteryPick.fansHint}</span>
                <button
                  type="button"
                  className="btn btn-ghost lab-miniact"
                  aria-pressed={fansOn > 0}
                  onClick={() => setFansOn(fansOn > 0 ? 0 : 1)}
                >
                  {fansOn > 0 ? p.batteryPick.fansOn : p.batteryPick.fansOff}
                </button>
              </div>
            </div>
          </Drawer>

          <Drawer title={p.groups.rolling} value={`${plan.wheel.tireDiameterIn}"`}>
            <Pick
              label={p.pickers.tire}
              items={wheelChoices.map((w) => ({ id: w.id, label: w.label, priceUsd: w.priceUsd }))}
              value={wheelId}
              onPick={(id) => {
                setWheelId(id);
                setRigHighlight("wheels");
              }}
              accent={CYAN}
              spec={`${p.tireDiaBefore}${plan.wheel.tireDiameterIn}" · ${plan.wheel.widthIn}" ${p.tireWide}${p.tireCrrBefore}${plan.wheel.crr}`}
              note={plan.wheel.note}
              hint={p.wheelHint}
            />
            <Pick
              label="Front wheel"
              items={[{ id: "", label: "Same as rear" }, ...wheelChoices.map((w) => ({ id: w.id, label: w.label, priceUsd: w.priceUsd }))]}
              value={frontWheelId}
              onPick={(id) => {
                setFrontWheelId(id);
                setRigHighlight("wheels");
              }}
              accent={CYAN}
              spec={plan.frontWheel ? `${plan.frontWheel.tireDiameterIn}" · ${plan.frontWheel.widthIn}" wide` : "Matches rear wheel"}
              note={plan.frontWheel?.note ?? "One wheel size front and rear - the common setup"}
              hint="E-motos often run a smaller front wheel for quicker steering"
            />
            <Pick
              label="Tire tread"
              items={tireTreads.map((t) => ({ id: t.id, label: t.label }))}
              value={treadId}
              onPick={(id) => {
                setTreadId(id);
                setRigHighlight("wheels");
              }}
              accent={CYAN}
              spec={`Rolling drag x${(tireTreads.find((t) => t.id === treadId)?.factor ?? 1).toFixed(2)}`}
              note={tireTreads.find((t) => t.id === treadId)?.note}
              hint="Tread changes the tire's look and grip style. Wheel size stays on the wheel picker."
            />
            {kit.kind === "mid" ? (
              <Pick
                label={p.pickers.sprocket}
                items={sprocketChoices.map((s) => ({ id: s.id, label: s.label, priceUsd: s.priceUsd }))}
                value={sprocketId || stockSprocketId}
                onPick={(id) => {
                  setSprocketId(id);
                  setRigHighlight("wheels");
                }}
                accent={VOLT}
                spec={`${stockSprocket.front}T front / ${plan.sprocket?.teeth ?? stockSprocket.rear}T rear · ${p.gearRatioBefore}${plan.setup.ratio.toFixed(2)}:1`}
                note={plan.sprocket?.note ?? p.sprocketStockNote}
                hint={p.sprocketHint}
              />
            ) : (
              <p className="lab-setnote">{p.sprocketNoChain}</p>
            )}
            <Pick
              label={p.looks.labels.brakeId}
              items={brakeSets}
              value={looks.brakeId}
              onPick={(id) => {
                setBrakeId(id);
                setRigHighlight("wheels");
              }}
              accent={VOLT}
              hint={p.looks.hints.brakeId}
            />
            <Pick
              label={p.pickers.suspension}
              items={suspensions.map((q) => ({ id: q.id, label: q.label, priceUsd: q.priceUsd }))}
              value={suspId}
              onPick={(id) => {
                setSuspId(id);
                setRigHighlight("suspension");
              }}
              accent={VOLT}
              note={suspensions.find((q) => q.id === suspId)?.note}
              hint={p.suspHint}
            />
            <Pick
              label={p.looks.labels.valvingId}
              items={valvings}
              value={looks.valvingId}
              onPick={(id) => {
                setValvingId(id);
                setRigHighlight("suspension");
              }}
              accent={VOLT}
              hint={p.looks.hints.valvingId}
            />
          </Drawer>

          <Drawer title={p.looks.title} value={bikeColors.find((c) => c.id === colorId)?.label}>
            {unlocked ? (
              <Pick
                label={p.frameColorLockLabel}
                items={bikeColors.map((c) => ({ id: c.id, label: c.label }))}
                value={colorId}
                onPick={setColorId}
                accent={FRAME}
                hint="Illustrative finishes for the frame, forks and body parts."
              />
            ) : (
              <MemberBar title={p.frameColorLockLabel} note={p.frameColorLocked} cta={p.looks.unlockCta} />
            )}
            <p className="lab-setnote">{p.looks.note}</p>
            {COSMETIC_KEYS.map((key) => {
              /* Brakes sit with the running gear above. */
              if (key === "brakeId" || key === "valvingId" || (key === "lensId" && looks.lightId !== "baja")) return null;
              return (
                <LookPick
                  key={key}
                  label={p.looks.labels[key]}
                  hint={p.looks.hints[key]}
                  items={COSMETIC_LISTS[key]}
                  value={looks[key]}
                  unlocked={unlocked}
                  onPick={(id) => {
                    setLook[key](id);
                    setRigHighlight(null);
                  }}
                />
              );
            })}
            {unlocked ? null : (
              <MemberBar title={p.looks.unlockTitle} note={p.looks.unlockNote} cta={p.looks.unlockCta} />
            )}
          </Drawer>

          <SkinShop value={skinEff} onPick={(id) => {
            setSkinId(id);
            setRigHighlight(null);
          }} />

          <Drawer title={p.groups.ride} value={`${weightLb} lb`}>
            <Slider
              label={p.weightLabel}
              value={weightLb}
              min={120}
              max={400}
              step={5}
              unit="lb"
              accent={WARN}
              onChange={(v) => {
                setWeightLb(v);
                setRigHighlight("frame");
              }}
              hint={`${p.weightHint} ${p.partsWeighBefore}${Math.round(plan.partsWeightLb)}${p.partsWeighTail}`}
            />
            <button type="button" className="btn btn-ghost lab-reset" onClick={reset}>
              {p.resetCta}
            </button>
          </Drawer>
        </div>

        <div className="build-calc lab-col lab-col-results">

          <div className="lab-reading" style={{ "--lab-status": VOLT, "--lab-ink": "var(--volt-soft)" } as CSSProperties}>
            {verdict}
          </div>

          {plan.issues.map((issue) => {
            const t = issueText(issue);
            const bad = issue.kind === "voltage" || issue.kind === "overvoltage" || issue.kind === "starved";
            const tone = bad ? DANGER : WARN;
            return (
              <div
                key={issue.kind}
                className="lab-reading"
                style={{ "--lab-status": tone, "--lab-ink": bad ? "var(--danger-soft)" : "var(--warn-soft)" } as CSSProperties}
              >
                <span>
                  <b>{t.lead}</b>
                  {rich(t.body)}
                </span>
                <span className="lab-reading-figures">{t.figures}</span>
              </div>
            );
          })}

          <Drawer className="lab-costsheet" title={p.costTitle} value={`${p.dollarsUnit}${plan.cost.totalUsd.toLocaleString("en-US")}`}>
            <dl className="lab-cost-list">
              {plan.cost.lines.map((line) => (
                <div key={line.label} className="lab-cost-row">
                  <dt className="lab-cost-name">
                    {line.label}
                    <span className="lab-cost-sub">{line.note}</span>
                  </dt>
                  <dd className="t-num lab-cost-fig">
                    {p.dollarsUnit}
                    {line.usd.toLocaleString("en-US")}
                  </dd>
                </div>
              ))}
            </dl>
            <div className="lab-cost-total">
              <span className="lab-cost-total-name">{p.costTotal}</span>
              <span className="t-num lab-cost-total-fig" style={{ "--lab-tone": over > 0 ? WARN : VOLT } as CSSProperties}>
                <Roll value={`${p.dollarsUnit}${plan.cost.totalUsd.toLocaleString("en-US")}`} />
              </span>
            </div>
            <p className="muted lab-setnote">
              {p.costBudgetBefore}
              {p.dollarsUnit}
              {plan.cost.budgetUsd.toLocaleString("en-US")} ·{" "}
              {Math.abs(over) < 25 ? p.costEven : over > 0 ? `${p.costOver}${p.dollarsUnit}${Math.abs(Math.round(over)).toLocaleString("en-US")}` : `${p.costUnder}${p.dollarsUnit}${Math.abs(Math.round(over)).toLocaleString("en-US")}`}
            </p>
          </Drawer>

          <Tiles
            items={[
              { l: p.tiles.range, v: `${Math.round(cr.rangeMiles)} ${p.milesUnit}`, note: `${cr.whPerMile.toFixed(1)} ${p.whMiUnit}`, tone: VOLT },
              { l: p.wattsWord, v: `${Math.round(cr.packW)} W`, note: p.wattsAll },
              { l: p.ampsWord, v: `${cr.amps.toFixed(0)} A`, note: `${cr.sagV.toFixed(1)} ${p.ampsSag}`, tone: cr.amps > ctrl.batteryAmps * 0.85 ? WARN : "var(--text)" },
              { l: p.energyWord, v: `${Math.round(plan.pack.wattHours)} Wh`, note: `${Math.round(plan.pack.usableWh)} ${p.whWord}`, tone: BLUE },
            ]}
          />
        </div>
      </div>


      <details className="muted lab-note ds-disclosure">
        <summary className="lab-summary">
          <b>{p.issues.footnoteLead}</b>
        </summary>
        <p className="lab-note-intro">{rich(p.body)}</p>
        <Prose text={p.issues.footnote} />
      </details>
      </div>
    </div>
    {shareOpen ? (
      <div
        className="build-share-backdrop"
        onClick={(event) => {
          if (event.target === event.currentTarget) closeShare();
        }}
      >
        <div className="build-share-dialog" role="dialog" aria-modal="true" aria-label={p.share.title}>
          <div className="build-share-head">
            <h3 className="t-h3">{p.share.title}</h3>
            <button type="button" className="build-share-close" aria-label={p.share.closeCta} onClick={closeShare}>
              ×
            </button>
          </div>
          <p className="t-sm">{p.share.note}</p>
          <div className="build-share-row">
            <input
              ref={shareInputRef}
              className="build-share-url"
              readOnly
              value={shareUrl}
              aria-label={p.share.linkLabel}
              onFocus={(event) => event.currentTarget.select()}
            />
            <button type="button" className="btn btn-primary lab-miniact" onClick={copyShareLink}>
              {p.share.copyCta}
            </button>
          </div>
          {canNativeShare ? (
            <button type="button" className="btn btn-ghost lab-miniact" onClick={nativeShare}>
              {p.share.nativeCta}
            </button>
          ) : null}
          <p className="t-meta build-share-status" role="status">
            {shareStatus === "copied" ? p.share.copied : shareStatus === "failed" ? p.share.failed : ""}
          </p>
        </div>
      </div>
    ) : null}
    {ridingChoices ? (
      <Suspense fallback={<div className="ride-loading" role="status">Loading the ride…</div>}>
        <RideYourSetup choices={ridingChoices} onExit={() => setRidingChoices(null)} />
      </Suspense>
    ) : null}
    </>
  );
}
