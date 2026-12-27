import { noteDeed } from "../lib/deeds";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { categories, symptoms, symptomsOf } from "../data";
import { readSentence } from "../engine/nlMatch";
import type { Cause, Severity, Symptom } from "../data/types";
import { copy } from "../data/copy";
import { EMoto3D } from "../components/labs/EMoto3D";
import type { Shot } from "../components/labs/garage";
import { rich } from "../components/ui/Rich";
import { severityOf } from "../components/ui/Badge";
import { usePrefs } from "../lib/usePrefs";
import { useSavedBuild } from "../lib/savedBuild";
import { useSeo } from "../lib/useSeo";
import { morphFrom } from "../lib/transitions";
import { pageMeta } from "../config/pages";
import "../styles/library.css";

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
const SPOTS: Record<string, { at: [number, number, number]; view: Shot }> = {
  battery: { at: [0.1, 0.68, 0.1], view: { at: [0.06, 0.74, 0], yaw: 0.55, pitch: 0.26, zoom: 0.62 } },
  motor: { at: [0.02, 0.4, 0.13], view: { at: [-0.06, 0.4, 0.05], yaw: 0.42, pitch: 0.1, zoom: 0.55 } },
  electrical: { at: [-0.2, 0.62, 0.1], view: { at: [-0.15, 0.6, 0], yaw: 0.35, pitch: 0.2, zoom: 0.6 } },
  controller: { at: [-0.14, 0.9, 0.05], view: { at: [-0.09, 0.78, 0], yaw: 0.5, pitch: 0.42, zoom: 0.55 } },
  display: { at: [0.36, 1.1, 0], view: { at: [0.34, 1.02, 0], yaw: -0.7, pitch: 0.5, zoom: 0.5 } },
  suspension: { at: [0.43, 0.84, 0.1], view: { at: [0.42, 0.62, 0], yaw: 0.85, pitch: 0.12, zoom: 0.7 } },
  brakes: { at: [0.61, 0.33, 0.08], view: { at: [0.58, 0.35, 0], yaw: 0.7, pitch: 0.1, zoom: 0.55 } },
  wheels: { at: [0.9, 0.55, 0.06], view: { at: [0.62, 0.36, 0], yaw: 0.75, pitch: 0.08, zoom: 0.62 } },
  drivetrain: { at: [-0.5, 0.3, 0.1], view: { at: [-0.4, 0.36, 0], yaw: 0.3, pitch: 0.1, zoom: 0.6 } },
};

/**
 * The symptoms library: a 3D bike with a marker on every area that breaks.
 *
 * Tapping a marker moves the camera there and leaves only that area's problems in the list.
 * The full list is always in the page's HTML, so every guide stays findable by search engines
 * and by anyone whose browser cannot draw 3D. The search
 * uses the same reader as `/diagnose`.
 */
export function Library() {
  useSeo(pageMeta("/library"));
  const c = copy.library;
  const prefs = usePrefs();
  const { choices } = useSavedBuild();
  const [area, setArea] = useState<string | null>(null);
  const [term, setTerm] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  const groups = useMemo(
    () =>
      categories
        .map((cat) => ({
          cat,
          guides: symptomsOf(cat.id)
            .map((s) => ({ s, worst: worstCause(s) }))
            .sort((a, b) => sevRank(b.worst?.severity ?? "cosmetic") - sevRank(a.worst?.severity ?? "cosmetic")),
        }))
        .filter((g) => g.guides.length > 0),
    [],
  );
  /* Older links point at `/library#battery` and the like. */
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (SPOTS[id]) setArea(id);
  }, []);

  /* The same reader as the Diagnose box, so typos and everyday words work here too. Half a word
     falls back to a plain match, which is what someone still typing wants to see. */
  const query = term.trim();
  const found = useMemo(() => {
    if (!query) return null;
    const read = readSentence(query).paths.map((p) => p.symptom.id);
    if (read.length) return read;
    const words = query.toLowerCase().split(/\s+/);
    return symptoms.filter((s) => words.every((w) => `${s.title} ${s.blurb} ${(s.say ?? []).join(" ")}`.toLowerCase().includes(w))).map((s) => s.id);
  }, [query]);
  const shown = groups
    .filter((g) => found || !area || g.cat.id === area)
    .map((g) => ({ ...g, guides: found ? g.guides.filter(({ s }) => found.includes(s.id)).sort((a, b) => found.indexOf(a.s.id) - found.indexOf(b.s.id)) : g.guides }))
    .filter((g) => g.guides.length > 0)
    .sort((a, b) => (found ? found.indexOf(a.guides[0].s.id) - found.indexOf(b.guides[0].s.id) : 0));

  const pick = (id: string | null) => {
    setArea(id);
    setTerm("");
    setOpenId(id ? (groups.find((g) => g.cat.id === id)?.guides[0].s.id ?? null) : null);
  };

  return (
    <div className="page symp">
      <header className="symp-head">
        <div>
          <h1 className="t-page">{c.h1}</h1>
          <p className="t-lead">{c.lead}</p>
        </div>
        <input
          className="field"
          type="search"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder={c.searchPlaceholder}
          aria-label={c.searchLabel}
        />
      </header>

      <div className="symp-body">
        <div className="symp-stage">
          <EMoto3D room quality={prefs.quality} choices={choices} label={c.bikeLabel} view={area ? SPOTS[area].view : null}>
            {groups.map(({ cat, guides }) => (
              <button
                key={cat.id}
                type="button"
                tabIndex={-1}
                aria-hidden="true"
                className="symp-spot"
                data-at={SPOTS[cat.id]?.at.join(",")}
                data-left={(SPOTS[cat.id]?.at[0] ?? 0) < -0.05 || undefined}
                data-on={cat.id === area || undefined}
                onClick={() => pick(cat.id === area ? null : cat.id)}
              >
                <i>{guides.length}</i>
                <span>{c.areas[cat.id]}</span>
              </button>
            ))}
          </EMoto3D>
        </div>

        <div className="symp-side">
          <div className="symp-areas" role="group" aria-label={c.areasLabel}>
            <button type="button" aria-pressed={!area} onClick={() => pick(null)}>
              {c.areaAll}
            </button>
            {groups.map(({ cat }) => (
              <button key={cat.id} type="button" aria-pressed={cat.id === area} onClick={() => pick(cat.id)}>
                {c.areas[cat.id]}
              </button>
            ))}
          </div>

          <div className="symp-list" aria-live="polite">
            {shown.map(({ cat, guides }) => (
              <section key={cat.id} aria-label={cat.name}>
                <h2>{c.areas[cat.id]}</h2>
                {guides.map(({ s, worst }) => {
                  const open = openId === s.id;
                  const top = [...s.causes].sort((a, b) => b.prior - a.prior)[0];
                  return (
                    <article key={s.id} className="symp-item" data-open={open || undefined} style={{ "--sev": worst ? severityOf(top ?? worst) : "var(--line)" } as CSSProperties}>
                      <h3 data-morph={s.slug}>
                        <button type="button" aria-expanded={open} onClick={() => {
                            setOpenId(open ? null : s.id);
                            noteDeed("faults", s.id);
                          }}>
                          <span>{SHORT[s.slug] ?? s.title}</span>
                          {worst ? <small>{copy.labels.severity[(top ?? worst).severity]}</small> : null}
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
                })}
              </section>
            ))}
            {!shown.length ? <p>{copy.diagnose.noResults}</p> : null}
          </div>
        </div>
      </div>

      <div className="symp-foot">
        <Link to="/codes">
          <strong>{c.codesBanner.h}</strong>
          <span>{c.codesBanner.cta}</span>
        </Link>
        <Link to="/diagnose">
          <strong>{c.footerNote}</strong>
          <span>{copy.nav.cta}</span>
        </Link>
      </div>
    </div>
  );
}

/**
 * The catch-all route.
 *
 * It used to offer one way out — back to the list it just failed to be — which is a
 * dead end for the rider who was looking for a specific guide. Two routes exist for
 * exactly this person: the troubleshooter, which takes a description instead of an
 * address, and the booking page. Both labels are the ones the header already prints,
 * so nothing new is worded here.
 */
export function NotFound() {
  const serviceLabel = copy.nav.items.find((i) => i.to === "/service")?.label ?? copy.legal.backToShop;
  return (
    <div className="page-narrow disc" style={{ textAlign: "center", paddingTop: 80 }}>
      <h1 className="t-h1">{copy.notFound.h1}</h1>
      <p className="muted" style={{ fontSize: "calc(15px * var(--text-scale))", lineHeight: 1.7, maxWidth: "46ch", margin: "12px auto 0" }}>
        {copy.notFound.body}
      </p>
      <div className="guide-card-actions" style={{ justifyContent: "center", marginTop: 18 }}>
        <Link to="/diagnose" className="btn btn-primary">
          {copy.nav.cta}
        </Link>
        <Link to="/service" className="btn btn-ghost">
          {serviceLabel}
        </Link>
        <Link to="/library" className="btn btn-ghost">
          {copy.notFound.cta}
        </Link>
      </div>
    </div>
  );
}
