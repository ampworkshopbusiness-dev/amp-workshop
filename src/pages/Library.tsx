import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { symptoms } from "../data";
import { readSentence } from "../engine/nlMatch";
import { copy } from "../data/copy";
import { EMoto3D } from "../components/labs/EMoto3D";
import { BikeSpots, SPOTS, SymptomItem, areaGroups } from "../components/ui/SymptomList";
import { usePrefs } from "../lib/usePrefs";
import { useSavedBuild } from "../lib/savedBuild";
import { useSeo } from "../lib/useSeo";
import { pageMeta } from "../config/pages";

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

  const groups = areaGroups;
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
            <BikeSpots area={area} onPick={pick} />
          </EMoto3D>
        </div>

        <div className="symp-side">
          <div className="symp-areas" role="group" aria-label={c.areasLabel}>
            <button type="button" aria-pressed={!area} onClick={() => pick(null)}>
              {c.areaAll}
            </button>
            {groups.map(({ cat }, n) => (
              <button key={cat.id} type="button" aria-pressed={cat.id === area} onClick={() => pick(cat.id)}>
                <i>{n + 1}</i> {c.areas[cat.id]}
              </button>
            ))}
          </div>

          <div className="symp-list" aria-live="polite">
            {shown.map(({ cat, guides }) => (
              <section key={cat.id} aria-label={cat.name}>
                <h2>{c.areas[cat.id]}</h2>
                {guides.map(({ s }) => (
                  <SymptomItem key={s.id} s={s} open={openId === s.id} onToggle={() => setOpenId(openId === s.id ? null : s.id)} />
                ))}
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
