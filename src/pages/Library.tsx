import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { CSSProperties } from "react";
import { categories, coverage, symptomsOf } from "../data";
import type { Cause, DiyLevel, Severity, Symptom } from "../data/types";
import { codeGroups } from "../data/codes";
import { copy } from "../data/copy";
import { Scene } from "../components/anim/Scene";
import { rich } from "../components/ui/Rich";
import { SeverityChip, severityOf } from "../components/ui/Badge";
import { useSeo } from "../lib/useSeo";
import { morphFrom } from "../lib/transitions";
import { pageMeta } from "../config/pages";

/**
 * The guide index, and the way into it for someone who has a symptom and no number.
 *
 * `/codes` takes what the dash printed; this page takes what the rider noticed. Before
 * this pass the page had no control at all — the prerendered HTML shipped zero
 * `input` or `select` — so the only way to find a guide was to read every card, and
 * every card wore the same filled button, so nothing on the screen read as the next
 * step. Three things were added, none of them an engine:
 *
 * 1. a search box that reuses the wording `/diagnose`'s picker already uses, filtering
 *    the already-loaded list on a couple of `includes` calls;
 * 2. facet chips for the two facts a rider actually sorts by — how bad it is, and how
 *    many tools it needs — both read out of `causes[]`, never invented;
 * 3. a severity code on the card and in the order, so the six guides that contain a
 *    `dangerous` cause are visible before you open them instead of after.
 *
 * The matching here is deliberately dumb. The real reader is `src/engine/nlMatch`, which
 * this page must not duplicate: a substring test that fails is honest, a second
 * half-engine nobody asked for is not.
 */

/**
 * Ascending, in exactly the order `src/data/types.ts` declares the union. This list
 * only ranks; every word the reader sees comes from `copy.labels.severity`.
 */
const SEVERITY_ORDER: Severity[] = ["cosmetic", "minor", "moderate", "serious", "dangerous"];
/** Same rule for the tools ladder: least wrenching first. */
const DIY_ORDER: DiyLevel[] = ["zero-tools", "basic", "intermediate", "pro-only"];

const sevRank = (s: Severity) => SEVERITY_ORDER.indexOf(s);

/** Short card labels (3-5 words). The full symptom title stays in the tooltip and blurb. */
const SHORT: Record<string, string> = {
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

/** The easiest job in the guide, for the "can I do this myself" facet. */
function easiestDiy(s: Symptom): DiyLevel | null {
  let best: DiyLevel | null = null;
  for (const c of s.causes) if (!best || DIY_ORDER.indexOf(c.diyLevel) < DIY_ORDER.indexOf(best)) best = c.diyLevel;
  return best;
}

export function Library() {
  useSeo(pageMeta("/library"));
  const built = useMemo(() => categories.filter((c) => symptomsOf(c.id).length > 0), []);

  const [term, setTerm] = useState("");
  const [sev, setSev] = useState<Severity | null>(null);
  const [diy, setDiy] = useState<DiyLevel | null>(null);
  /* One card expands inline at a time: likely cause + starting confidence. */
  const [openId, setOpenId] = useState<string | null>(null);
  const boxRef = useRef<HTMLInputElement | null>(null);

  const needle = term.trim().toLowerCase();
  const words = needle.split(/\s+/).filter(Boolean);
  const filtering = words.length > 0 || !!sev || !!diy;

  /*
   * The loaded list, filtered locally. Every word has to appear somewhere in the
   * guide's own title, blurb, headline or category name — so "spongy lever" finds the
   * brake-feel guide while "lever spongy" does not, which is the honest limit of a
   * substring test, shown as a count instead of hidden behind a confident empty list.
   */
  const hit = (s: Symptom, catName: string) => {
    const hay = `${s.title} ${s.blurb} ${s.guideTitle} ${s.guideIntro} ${catName}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  };

  /* Severity and tools are properties of the causes, so both facets cost one pass. */
  const prepared = useMemo(
    () =>
      built.map((cat) => ({
        cat,
        guides: symptomsOf(cat.id)
          .map((s) => ({ s, worst: worstCause(s), easy: easiestDiy(s) }))
          .sort((a, b) => sevRank(b.worst?.severity ?? "cosmetic") - sevRank(a.worst?.severity ?? "cosmetic")),
      })),
    [built],
  );

  const shown = useMemo(
    () =>
      prepared
        .map((g) => ({
          ...g,
          guides: g.guides.filter(
            ({ s, worst, easy }) =>
              hit(s, g.cat.name) && (!sev || worst?.severity === sev) && (!diy || easy === diy),
          ),
        }))
        .filter((g) => g.guides.length > 0),
    [prepared, needle, sev, diy],
  );

  const guideCount = shown.reduce((n, g) => n + g.guides.length, 0);
  const totalGuides = prepared.reduce((n, g) => n + g.guides.length, 0);

  /* Only facets the corpus can actually satisfy get a control, so none of them are dead. */
  const sevCounts = useMemo(() => {
    const m = new Map<Severity, number>();
    for (const g of prepared) for (const { worst } of g.guides) if (worst) m.set(worst.severity, (m.get(worst.severity) ?? 0) + 1);
    return SEVERITY_ORDER.filter((s) => m.has(s)).map((s) => [s, m.get(s)!] as const);
  }, [prepared]);
  const diyCounts = useMemo(() => {
    const m = new Map<DiyLevel, number>();
    for (const g of prepared) for (const { easy } of g.guides) if (easy) m.set(easy, (m.get(easy) ?? 0) + 1);
    return DIY_ORDER.filter((d) => m.has(d)).map((d) => [d, m.get(d)!] as const);
  }, [prepared]);

  /*
   * Empties the box and both facets, then returns the caret to the box so a second try
   * is one keystroke away. Its label is the only new word this page authors, because
   * `src/data/copy.ts` has no key for clearing a filter and this pass may not edit data.
   */
  function clearAll() {
    setTerm("");
    setSev(null);
    setDiy(null);
    boxRef.current?.focus();
  }

  return (
    <div className="page disc">
      <header className="stack stack-2" style={{ maxWidth: 680, marginBottom: 20 }}>
        <h1 className="t-page">{copy.library.h1}</h1>
        <p className="t-lead">
          {coverage.symptoms} {copy.library.ledeAfterFirst} {coverage.questions}{" "}
          {copy.library.ledeAfterSecond} {coverage.causes} {copy.library.ledeAfter}
        </p>
      </header>

      {/*
        The control block, above the door to `/codes`: this is the first thing a rider
        who has nothing but a symptom needs, and it used to not exist at all.
      */}
      <section className="lib-search" aria-label={copy.library.h1} style={{ marginBottom: 18 }}>
        <div className="disc-search">
          <label className="t-kicker" htmlFor="lib-search" style={{ "--tone": "var(--cyan)" } as CSSProperties}>
            {copy.codes.searchLabel}
          </label>
          <input
            id="lib-search"
            ref={boxRef}
            className="field"
            type="search"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && term) {
                e.preventDefault();
                setTerm("");
              }
            }}
            placeholder={copy.diagnose.searchPlaceholder}
            aria-describedby={filtering ? "lib-search-state" : undefined}
          />
        </div>
        <div className="disc-term" id="lib-search-state" aria-live="polite">
          <span className="disc-term-count">
            {guideCount} / {totalGuides}
          </span>
          {filtering && (
            <button type="button" className="disc-clear" onClick={clearAll}>
              <span className="disc-clear-x" aria-hidden>
                ×
              </span>
              Clear
            </button>
          )}
        </div>
      </section>

      {/*
        Two facet rows, both from fields that already exist on every cause. A chosen
        facet is a filled box, the same outlined-or-filled vocabulary the tab strip
        uses, and each one carries the number of guides behind it.
      */}
      <div className="disc-facets" style={{ marginBottom: 20 }}>
        {sevCounts.length > 0 && (
          <div className="disc-facet-group">
            {/* Both row labels are the site's own words for the same two questions —
                how bad, and who holds the wrench — lifted from the library chip and from
                the guess card rather than written fresh. */}
            <span
              className="t-kicker disc-facet-lead"
              style={{ "--tone": "var(--ds-cyan-soft)" } as CSSProperties}
            >
              {copy.library.chipUrgent}
            </span>
            {sevCounts.map(([s, n]) => (
              <button
                key={s}
                type="button"
                className="disc-facet"
                style={
                  {
                    "--tone":
                      s === "dangerous"
                        ? "var(--ds-cyan-soft)"
                        : s === "serious" || s === "moderate"
                          ? "var(--ds-cyan-hi)"
                          : "var(--muted)",
                  } as CSSProperties
                }
                aria-pressed={sev === s}
                onClick={() => setSev((cur) => (cur === s ? null : s))}
              >
                {copy.labels.severity[s]}
                <span className="disc-facet-n">{n}</span>
              </button>
            ))}
          </div>
        )}
        {diyCounts.length > 0 && (
          <div className="disc-facet-group">
            <span
              className="t-kicker disc-facet-lead"
              style={{ "--tone": "var(--volt)" } as CSSProperties}
            >
              {copy.diagnose.guess.adviceTitle}
            </span>
            {diyCounts.map(([d, n]) => (
              <button
                key={d}
                type="button"
                className="disc-facet"
                style={{ "--tone": d === "pro-only" ? "var(--volt-hi)" : "var(--volt)" } as CSSProperties}
                aria-pressed={diy === d}
                onClick={() => setDiy((cur) => (cur === d ? null : d))}
              >
                {copy.labels.diy[d]}
                <span className="disc-facet-n">{n}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <nav aria-label="Categories" className="tabbox disc-flex" style={{ marginBottom: 26 }}>
        {shown.map(({ cat, guides }) => (
          <a key={cat.id} href={`#${cat.id}`} className="tab" style={{ "--tone": cat.accent } as CSSProperties}>
            <span className="tab-dot" aria-hidden />
            {cat.name}
            <span className="tab-count">{guides.length}</span>
          </a>
        ))}
      </nav>

      {!shown.length && (
        <div className="card-plain stack stack-2" style={{ marginBottom: 26 }}>
          <p className="t-sm" style={{ margin: 0 }}>
            {copy.diagnose.noResults}
          </p>
          <div className="disc-flex guide-card-actions">
            <Link to="/diagnose" className="btn btn-primary">
              {copy.nav.cta}
            </Link>
            <button type="button" className="disc-clear" onClick={clearAll}>
              <span className="disc-clear-x" aria-hidden>
                ×
              </span>
              Clear
            </button>
          </div>
        </div>
      )}

      <div className="disc-grid" style={{ gap: 30 }}>
        {/*
          The jump strip above is anchors to groups on this page, so the code library does
          not belong in it: a link off the page wearing the same box would read as another
          category of symptom. It gets a block of its own, first in the reading order, for
          the reason `copy.library.codesBanner` states. Both figures come from the data -
          `coverage.codes` is what `/codes` lists and `codeGroups.length` is the same count
          that page's "code formats" chip prints - so neither can drift from the reference
          it is advertising. The whole banner is one `<Link>` rather than a clickable div,
          so it takes a single tab stop and the sheet's own focus ring.
        */}
        <Link
          to="/codes"
          className="panel disc-grid"
          style={{
            gap: 13,
            padding: "18px 20px",
            color: "var(--text)",
            textDecoration: "none",
            background: "var(--panel)",
            /* A flat bar down the leading edge in the active accent: weight without a
               shadow, a glow or a blue wash over the whole card. */
            boxShadow: "inset 3px 0 0 var(--accent)",
          }}
        >
          <span className="t-kicker" style={{ "--tone": "var(--accent)" } as CSSProperties}>
            {copy.library.codesBanner.kicker}
          </span>
          <strong className="t-h2" style={{ color: "var(--text)" }}>
            {copy.library.codesBanner.h}
          </strong>
          <p className="t-sm" style={{ margin: 0 }}>
            {copy.library.codesBanner.blurb}
          </p>
          <div
            className="disc-flex"
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 10,
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <div className="disc-flex chip-row">
              <span className="chip t-num" style={{ color: "var(--text-2)" }}>
                {coverage.codes} {copy.library.codesBanner.codesCount}
              </span>
              <span className="chip t-num">
                {codeGroups.length} {copy.library.codesBanner.brandsCount}
              </span>
            </div>
            <span className="btn btn-primary lib-codes-cta">
              {copy.library.codesBanner.cta}
              <span aria-hidden>→</span>
            </span>
          </div>
        </Link>

        {shown.map(({ cat, guides }) => (
          <section key={cat.id} id={cat.id} className="disc-anchor" style={{ scrollMarginTop: 90 }}>
            <div className="lib-group">
              <div className="panel disc-grid" style={{ padding: 16, gap: 12 }}>
                {/* Same order as the home page's category cards: the name and what it
                    covers first, the picture underneath it. */}
                <div className="disc-grid">
                  <h2 className="t-h3 lib-cat-name">
                    <span className="lib-cat-dot" aria-hidden="true" />
                    {cat.name}
                  </h2>
                  <p className="t-sm" style={{ margin: "7px 0 0", color: "var(--muted)" }}>
                    {cat.tagline}
                  </p>
                </div>
                <Scene animation={cat.animation} label={cat.name} compact />
              </div>
              <div className="lib-cards">
                {guides.map(({ s, worst }, i) => {
                  /*
                   * One filled action per group. The card that sorts first is the one the
                   * severity ladder put on top, so the primary button ends up on the guide a
                   * rider should open first rather than on all four of them at once.
                   *
                   * `is-worst` widens the severity edge from 3px to 4px: a guide carrying a
                   * `dangerous` cause has to read differently from one carrying a `minor`
                   * cause before anyone reads the chip.
                   */
                  const lead = i === 0;
                  const critical = worst?.severity === "dangerous";
                  const top = [...s.causes].sort((a, b) => b.prior - a.prior)[0];
                  /* Starting confidence from the cause's own prior rank (3 common / 2 plausible / 1 long shot). */
                  const conf = top ? Math.round((top.prior / 3) * 62) : 0;
                  const open = openId === s.id;
                  return (
                    <div
                      key={s.id}
                      className={critical ? "panel guide-card is-worst" : "panel guide-card"}
                      style={
                        {
                          padding: 15,
                          "--sev": worst ? severityOf(worst) : "var(--line)",
                        } as CSSProperties
                      }
                    >
                      <div className="guide-card-head">
                        {worst && <SeverityChip severity={worst.severity} />}
                        {s.common && <span className="chip" style={{ color: cat.accent }}>{copy.library.chipCommon}</span>}
                        {s.urgent && <span className="chip" style={{ color: "var(--ds-cyan-soft)" }}>{copy.library.chipUrgent}</span>}
                        <span className="muted t-num" style={{ fontSize: "calc(13px * var(--text-scale))" }}>
                          {s.questions.length} {copy.library.checksCount}
                        </span>
                      </div>
                      {/* The title is the shared element, so the id lives here and the click
                          handler lives on the link: the button's box says nothing about the h1. */}
                      <button
                        type="button"
                        className="lib-card-toggle"
                        aria-expanded={open}
                        aria-controls={open ? `lib-x-${s.id}` : undefined}
                        onClick={() => setOpenId(open ? null : s.id)}
                      >
                        <h3 className="t-h3" data-morph={s.slug} title={s.title}>
                          {SHORT[s.slug] ?? s.title}
                        </h3>
                        <span className="lib-card-chev" aria-hidden="true" />
                      </button>
                      <p className="t-sm" style={{ margin: "8px 0 13px" }}>
                        {rich(s.blurb)}
                      </p>
                      {open && (
                        <div className="lib-expand" id={`lib-x-${s.id}`}>
                          {top && (
                            <div className="lib-likely">
                              <span
                                className="ds-ring"
                                style={{ "--p": conf, "--ring-size": "48px" } as CSSProperties}
                                role="img"
                                aria-label={`${conf} percent starting confidence`}
                              >
                                <span>{conf}%</span>
                              </span>
                              <div>
                                <span className="t-kicker">Likely cause</span>
                                <strong className="lib-likely-name">{top.name}</strong>
                                <p className="t-sm">{top.summary}</p>
                              </div>
                            </div>
                          )}
                          <div className="guide-card-actions">
                            <Link
                              to={`/diagnose?s=${s.id}`}
                              className={lead ? "btn btn-primary" : "btn btn-ghost"}
                              style={{ padding: "9px 15px", fontSize: "calc(14px * var(--text-scale))" }}
                            >
                              {copy.library.walkCta}
                            </Link>
                            <Link
                              to={`/guide/${s.slug}`}
                              className={lead ? "btn btn-ghost" : "linkish t-sm"}
                              style={lead ? { padding: "9px 15px", fontSize: "calc(14px * var(--text-scale))" } : undefined}
                              onClick={() => morphFrom(s.slug)}
                            >
                              {copy.library.readCta}
                            </Link>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        ))}
      </div>

      <p className="t-body" style={{ marginTop: 34 }}>
        {copy.library.footerNote}{" "}
        <Link to="/diagnose" style={{ color: "var(--cyan)" }}>
          {copy.nav.cta}
        </Link>
        .
      </p>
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
