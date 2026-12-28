import type { CSSProperties } from "react";
import { Link } from "react-router-dom";
import { categories, symptomsOf } from "../../data";
import { copy } from "../../data/copy";
import type { Cause, Severity, Symptom } from "../../data/types";
import { noteDeed } from "../../lib/deeds";
import { morphFrom } from "../../lib/transitions";
import type { Shot } from "../labs/garage";
import { severityOf } from "./Badge";
import { rich } from "./Rich";
import "../../styles/library.css";

/** The bike with a number on every area that breaks, and the list each number opens. Used by the library and the home page. */

/** Ascending, in the order `src/data/types.ts` declares. It only ranks; words come from copy. */
const SEVERITY_ORDER: Severity[] = ["cosmetic", "minor", "moderate", "serious", "dangerous"];
const sevRank = (s: Severity) => SEVERITY_ORDER.indexOf(s);

/** Short card labels (3-5 words). The full symptom title stays in the tooltip and blurb. */
const SHORT: Record<string, string> = {
  "ebike-replacement-part-which-one-fits": "Which part fits",
  "ebike-chain-cassette-brake-pads-wear-out-fast": "Parts wear out fast",
  "ebike-uncomfortable-seat-too-tall-sore-hands": "Doesn't fit or hurts",
  "ebike-broken-fender-mirror-grip-kickstand-mount": "Broken add-on",
  "ebike-usb-gps-app-remote-firmware-not-working": "USB, app or button",
  "ebike-walk-mode-reverse-cruise-assist-levels-not-working": "Modes don't work",
  "ebike-belt-drive-squeaks-slips-or-snapped": "Drive belt",
  "ebike-dies-under-load": "Dies on hills",
  "ebike-battery-wont-charge": "Battery won't charge",
  "ebike-brake-lever-spongy-weak": "Spongy brake lever",
  "ebike-brakes-squealing-rubbing-ticking": "Brakes squeal or rub",
  "ebike-controller-settings-wrong": "Bike behaves wrong",
  "fardriver-vooc-wont-connect": "App won't connect",
  "ebike-display-blank-flickering-error-code": "Blank or flickering screen",
  "ebike-pedal-assist-delayed-lagging": "Assist kicks in late",
  "ebike-chain-skipping-under-load": "Chain skips under load",
  "ebike-power-cuts-out-over-bumps": "Power cuts over bumps",
  "ebike-hub-motor-noise-clicking-grinding": "Hub motor noise",
  "ebike-motor-no-assist-cuts-out": "Motor cuts out",
  "ebike-front-fork-dives-under-braking": "Front end dives",
  "ebike-rear-suspension-bottoming-out": "Rear bottoms out",
  "ebike-handlebars-wobble-or-click-when-braking": "Handlebars wobble",
  "ebike-flat-tire-keeps-losing-air": "Flat tire",
  "ebike-wheel-wobbles-broken-spoke": "Wheel wobbles",
  "ebike-throttle-stuck-bike-takes-off": "Throttle sticks",
  "ebike-wont-turn-on-no-power": "Won't turn on",
  "ebike-stopped-working-after-rain": "Dead after rain",
  "ebike-lights-or-horn-not-working": "Lights or horn out",
  "ebike-battery-swollen-hot-or-smells": "Swollen or hot battery",
  "ebike-battery-wont-lock-or-rattles": "Battery loose or stuck",
  "ebike-wheel-hard-to-turn-feels-like-brakes-on": "Wheel drags",
  "ebike-top-speed-too-low": "Lost top speed",
  "ebike-speedometer-wrong-or-zero": "Wrong speed shown",
  "ebike-gears-wont-shift": "Gears won't shift",
  "ebike-chain-falls-off-or-snapped": "Chain falls off",
  "ebike-creaking-clicking-noise-cant-find": "Mystery creak",
  "ebike-alarm-key-or-remote-problem": "Key or alarm trouble",
  "ebike-checks-after-a-crash": "After a crash",
};

/**
 * The worst cause in a guide, which is the severity the guide has to be filed under.
 *
 * A page about a brake lever that contains one `dangerous` cause is a dangerous page
 * when you are choosing what to read, whatever the other four causes say. Derived from
 * `causes[].severity` only — no second opinion.
 */
function worstCause(s: Symptom): Cause | null {
  let worst: Cause | null = null;
  for (const c of s.causes) if (!worst || sevRank(c.severity) > sevRank(worst.severity)) worst = c;
  return worst;
}

/** Where each area sits on the bike, and the camera position that shows it. */
export const SPOTS: Record<string, { at: [number, number, number]; view: Shot; wheel?: true }> = {
  battery: { at: [0.1, 0.68, 0.1], view: { at: [0.06, 0.74, 0], yaw: 0.55, pitch: 0.26, zoom: 0.62 } },
  motor: { at: [0.02, 0.4, 0.13], view: { at: [-0.06, 0.4, 0.05], yaw: 0.42, pitch: 0.1, zoom: 0.55 } },
  electrical: { at: [-0.2, 0.62, 0.1], view: { at: [-0.15, 0.6, 0], yaw: 0.35, pitch: 0.2, zoom: 0.6 } },
  controller: { at: [-0.14, 0.9, 0.05], view: { at: [-0.09, 0.78, 0], yaw: 0.5, pitch: 0.42, zoom: 0.55 } },
  display: { at: [0.36, 1.1, 0], view: { at: [0.34, 1.02, 0], yaw: -0.7, pitch: 0.5, zoom: 0.5 } },
  suspension: { at: [0.43, 0.84, 0.1], view: { at: [0.42, 0.62, 0], yaw: 0.85, pitch: 0.12, zoom: 0.7 } },
  brakes: { at: [0.61, 0.33, 0.08], wheel: true, view: { at: [0.58, 0.35, 0], yaw: 0.7, pitch: 0.1, zoom: 0.55 } },
  wheels: { at: [0.9, 0.55, 0.06], wheel: true, view: { at: [0.62, 0.36, 0], yaw: 0.75, pitch: 0.08, zoom: 0.62 } },
  drivetrain: { at: [-0.5, 0.3, 0.1], wheel: true, view: { at: [-0.4, 0.36, 0], yaw: 0.3, pitch: 0.1, zoom: 0.6 } },
};

/** Every area with its guides, worst first. */
export const areaGroups = categories
  .map((cat) => ({
    cat,
    guides: symptomsOf(cat.id)
      .map((s) => ({ s, worst: worstCause(s) }))
      .sort((a, b) => sevRank(b.worst?.severity ?? "cosmetic") - sevRank(a.worst?.severity ?? "cosmetic")),
  }))
  .filter((g) => g.guides.length > 0);

/** The numbers on the bike, one per area, matching the numbers beside the area names. Goes inside `EMoto3D`. */
export function BikeSpots({ area, onPick }: { area: string | null; onPick: (id: string | null) => void }) {
  return areaGroups.map(({ cat }, n) => (
    <button
      key={cat.id}
      type="button"
      tabIndex={-1}
      aria-hidden="true"
      className="symp-spot"
      data-at={SPOTS[cat.id]?.at.join(",")}
      data-wheel={SPOTS[cat.id]?.wheel}
      data-left={(SPOTS[cat.id]?.at[0] ?? 0) < -0.05 || undefined}
      data-flip={cat.id === "wheels" || undefined}
      data-on={cat.id === area || undefined}
      onClick={() => onPick(cat.id === area ? null : cat.id)}
    >
      <i>{n + 1}</i>
      <span>{copy.library.areas[cat.id]}</span>
    </button>
  ));
}

/** One problem: its name, and under it the short answer with the way to work through it. */
export function SymptomItem({ s, open, onToggle, cause, note }: { s: Symptom; open: boolean; onToggle: () => void; cause?: Cause; note?: string }) {
  const c = copy.library;
  const top = cause ?? [...s.causes].sort((a, b) => b.prior - a.prior)[0];
  return (
    <article className="symp-item" data-open={open || undefined} style={{ "--sev": top ? severityOf(top) : "var(--line)" } as CSSProperties}>
      <h3 data-morph={s.slug}>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => {
            onToggle();
            noteDeed("faults", s.id);
          }}
        >
          <span>{SHORT[s.slug] ?? s.title}</span>
          {top ? <small>{note ?? copy.labels.severity[top.severity]}</small> : null}
        </button>
      </h3>
      {/* Always in the page, so the guide link is there for search engines. */}
      <div className="symp-more" inert={!open}>
        <div>
          <p>{rich(s.blurb)}</p>
          {top ? (
            <p className="symp-cause">
              <b>{c.likely}</b> {top.name}
            </p>
          ) : null}
          <div className="symp-actions">
            <Link to={`/diagnose?s=${s.id}`} className="btn btn-primary">
              {c.walkCta}
            </Link>
            <Link to={`/guide/${s.slug}`} className="btn btn-ghost" onClick={() => morphFrom(s.slug)}>
              {c.readCta}
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}
