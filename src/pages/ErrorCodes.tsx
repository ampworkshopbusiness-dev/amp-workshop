import { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { CSSProperties } from "react";
import { codeGroups, confirmedCount, codeCount, faultClasses } from "../data/codes";
import type { FaultClass } from "../data/codes";
import { symptomById } from "../data";
import { site } from "../data/categories";
import { copy } from "../data/copy";
import { Scene } from "../components/anim/Scene";
import { rich } from "../components/ui/Rich";
import { morphSource } from "../components/fx/RouteStage";
import { SeverityChip } from "../components/ui/Badge";
import { PartLinkRow } from "../components/money/Parts";
import { useSeo } from "../lib/useSeo";
import { pageMeta } from "../config/pages";

/** Which sticker each fault mechanism's parts wear, by the class id. */
const PART_CATEGORY: Record<string, string> = {
  undervoltage: "electrical",
  mosfet: "controller",
  hall: "motor",
  "brake-cut": "brakes",
  comms: "display",
};

/**
 * The three "before you search" cards, by position: the wording is content, the color is
 * not, so the tint stays here and the text comes from `copy.codes.situations`.
 */
const SITUATION_TONES = ["var(--danger)", "var(--warn)", "var(--info)"];

/**
 * The scenes here sit inside full-width articles, and a 320x200 drawing left to
 * scale with them ends up larger than the text explaining it. Capped just above
 * its authored size, so the caption stays legible and nine of them stop adding up
 * to more scroll than the reference itself.
 */
const SCENE_MAX = 360;

/**
 * The fault-code reference.
 *
 * Built the other way round from a normal code list. A list of numbers and meanings
 * is only as good as its source, and for most of these controllers there is no
 * source - so the page leads with the mechanisms, which are explainable, and treats
 * brand numbers as an index into them, with every unconfirmed meaning visibly marked.
 *
 * Search crosses both halves: someone arriving with "E18" and no idea what it is
 * still lands on something they can act on.
 */
function ClassCard({ f }: { f: FaultClass }) {
  const guides = f.relatedSymptoms.map((id) => symptomById.get(id)).filter(Boolean);
  /*
   * `dangerous` is the only severity this page has to win with, so it gets the heavier
   * edge (`is-worst`, the same step the library cards take) and the owner's own words
   * above the grade. The grade itself comes from `SeverityChip`, which is the one place
   * severity is turned into a colour and a word - printing `f.severity` here put the raw
   * enum value on the page instead of the published label ("moderate", not "Fix soon").
   */
  const critical = f.severity === "dangerous";
  return (
    <article
      data-reveal
      className={critical ? "card-tint is-worst" : "card-tint"}
      style={{ "--tint": f.tone } as CSSProperties}
    >
      <div className="disc-flex guide-card-head" style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
        {critical && (
          <span className="chip" style={{ color: "var(--danger)", borderColor: "var(--danger)" }}>
            {copy.codes.severityDangerous}
          </span>
        )}
        <SeverityChip severity={f.severity} />
        <span className="t-meta t-num">
          ${f.costEstUsd[0]}–${f.costEstUsd[1]} {copy.codes.typicalCost}
        </span>
      </div>

      <h3 className="t-h3" style={{ color: f.tone }}>
        {f.name}
      </h3>

      <p className="t-sm" style={{ marginTop: 8 }}>
        {rich(f.what)}
      </p>

      {/*
        Two columns only once there is room for two. `repeat(auto-fit, minmax(268px, 1fr))`
        put a 268px min-content floor under a `.stack` whose implicit track was sized from
        exactly that floor, which is how a phone got a sideways scroll from a card that
        looked fine on a desktop.
      */}
      <div className="mech-grid">
        <div className="stack stack-2">
          <h4 className="t-kicker" style={{ "--tone": f.tone } as CSSProperties}>
            {copy.codes.whyTitle}
          </h4>
          <p className="t-sm" style={{ maxWidth: "none" }}>
            {rich(f.why)}
          </p>
          <div className="disc-flex chip-row">
            {f.aka.map((a) => (
              <span key={a} className="chip t-num" style={{ color: "var(--muted)" }}>
                {a}
              </span>
            ))}
          </div>
        </div>

        <div className="stack stack-2">
          <h4 className="t-kicker" style={{ "--tone": f.tone } as CSSProperties}>
            {copy.codes.checksTitle}
          </h4>
          <ol className="list" style={{ maxWidth: "none", paddingLeft: 22 }}>
            {f.checks.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ol>
        </div>
      </div>

      <div className="stack stack-3" style={{ marginTop: 16 }}>
        <div>
          <span className="t-kicker" style={{ "--tone": "var(--volt)" } as CSSProperties}>
            {copy.codes.fixTitle}
          </span>
          <p className="t-sm" style={{ marginTop: 7 }}>
            {rich(f.fix)}
          </p>
        </div>
        {f.parts && f.parts.length > 0 && (
          <div>
            <span className="t-kicker" style={{ "--tone": "var(--rose)" } as CSSProperties}>
              {copy.codes.partsTitle}
            </span>
            <div className="part-rows">
              {f.parts.map((p) => (
                <PartLinkRow key={p.name} part={p} categoryId={PART_CATEGORY[f.id]} />
              ))}
            </div>
          </div>
        )}
        <p
          className="t-sm"
          style={{
            borderLeft: `3px solid ${critical ? "var(--danger)" : "var(--warn)"}`,
            background: "var(--warn-dim)",
            padding: "11px 13px",
            borderRadius: "0 var(--radius) var(--radius) 0",
            maxWidth: "none",
          }}
        >
          <strong style={{ color: critical ? "var(--danger)" : "var(--warn-soft)" }}>
            {copy.codes.stopTitle}
          </strong>{" "}
          {rich(f.escalate)}
        </p>
        {guides.length > 0 && (
          <div className="disc-flex tab-row">
            {guides.map((g) => (
              <Link
                key={g!.id}
                to={`/guide/${g!.slug}`}
                className="tab"
                style={{ "--tone": "var(--info)" } as CSSProperties}
                {...morphSource(g!.slug)}
              >
                {g!.title}
              </Link>
            ))}
          </div>
        )}
      </div>

      <Scene animation={f.animation} fault={f.fault} label={`${f.name} explained`} compact maxWidth={SCENE_MAX} />
    </article>
  );
}

export function ErrorCodes() {
  useSeo(pageMeta("/codes"));
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  const needle = q.trim().toLowerCase();
  const hit = (parts: (string | undefined)[]) =>
    !needle || parts.some((p) => (p ?? "").toLowerCase().includes(needle));

  const classes = useMemo(
    () => faultClasses.filter((f) => hit([f.name, f.what, f.why, ...f.aka, ...f.checks])),
    [needle],
  );
  const groups = useMemo(
    () =>
      codeGroups
        .map((g) => ({
          ...g,
          codes: needle ? g.codes.filter((c) => hit([c.code, c.meaning, c.likely, g.brand])) : g.codes,
        }))
        .filter((g) => g.codes.length > 0),
    [needle],
  );
  const unconfirmed = codeCount - confirmedCount;
  const searchRef = useRef<HTMLInputElement | null>(null);
  /** Counts the visible rows rather than trusting a label: the table is the truth. */
  const codeHits = groups.reduce((n, g) => n + g.codes.length, 0);

  /*
   * One control that empties the field and puts the caret back where the rider was
   * working. The native search "x" is per-engine, invisible until there is text, and
   * about 14px wide — not something a front door can depend on.
   *
   * Its label is the only new word on this page, because `src/data/copy.ts` has no key
   * for clearing a filter and this pass may not edit data. It belongs in `copy.labels`.
   */
  function clearTerm() {
    setQ("");
    searchRef.current?.focus();
  }

  return (
    <div className="page disc">
      <header className="stack stack-3" style={{ maxWidth: 720, marginBottom: 24 }}>
        <h1 className="t-page">{copy.codes.h1}</h1>
        <p className="t-lead">{copy.codes.lead}</p>
        <div className="disc-flex chip-row">
          <span className="chip" style={{ color: "var(--volt)", borderColor: "var(--volt)" }}>
            {faultClasses.length} {copy.codes.mechanismsChip}
          </span>
          <span className="chip" style={{ color: "var(--warn)", borderColor: "var(--warn)" }}>
            {confirmedCount} {copy.codes.sourcedMiddle} {codeCount} {copy.codes.sourcedEnd}
          </span>
          <span className="chip" style={{ color: "var(--muted)" }}>
            {codeGroups.length} {copy.codes.formatsChip}
          </span>
        </div>
        {/*
          The reverse of the banner on `/library`, and up here rather than only in the last
          section, because someone with a symptom and no number has to scroll the entire
          reference to reach that one. Cyan is the colour the header tab wears for the
          symptom library, so the two ends of the trip look like the same door.
        */}
        <p className="t-sm" style={{ margin: 0 }}>
          {copy.codes.noCodeLead}{" "}
          <Link to="/library" style={{ color: "var(--cyan)" }}>
            {copy.codes.noCodeCta}
          </Link>
        </p>
      </header>

      <section className="card-plain stack stack-3" style={{ marginBottom: 22 }}>
        <h2 className="t-h2">{copy.codes.beforeTitle}</h2>
        <p className="t-body">{copy.codes.beforeBody}</p>
        <Scene animation="error-code" label={copy.codes.sceneLabel} compact maxWidth={SCENE_MAX} />
        <div className="situation-grid">
          {copy.codes.situations.map((c, i) => (
            <div
              key={c.h}
              className="card-tint stack stack-1"
              style={{ "--tint": SITUATION_TONES[i] } as CSSProperties}
            >
              <h3 className="t-h3" style={{ color: SITUATION_TONES[i] }}>
                {c.h}
              </h3>
              <p className="t-sm" style={{ maxWidth: "none" }}>
                {c.p}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/*
        The search reads as unforgiving because it is one substring test: a term that
        misses has to be seen, counted and thrown away without reaching for a
        browser-specific control. Nothing here changes what matches — the term is echoed
        from `q`, the two figures are derived from the filtered arrays.

        The count line is in the tree from the first render rather than only once a term
        exists: a live region created in the same commit as its own text is a region no
        screen reader reliably announces, which is the whole point of the line. `/library`
        already ships it this way.
      */}
      <div
        className="disc-search"
        role="search"
        aria-label={copy.codes.searchLabel}
        style={{ marginBottom: 20 }}
      >
        <label className="t-kicker" htmlFor="code-search" style={{ "--tone": "var(--violet)" } as CSSProperties}>
          {copy.codes.searchLabel}
        </label>
        <input
          id="code-search"
          ref={searchRef}
          className="field"
          type="search"
          value={q}
          /* A filter, not a form: there is nothing for the keyboard's action key to send,
             and `search` is the label that matches what typing here already does. */
          enterKeyHint="search"
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape" && q) {
              e.preventDefault();
              clearTerm();
            }
          }}
          placeholder={copy.codes.searchPlaceholder}
          aria-describedby="code-search-state"
          style={{ maxWidth: 460 }}
        />
        <div className="disc-term" id="code-search-state" aria-live="polite">
          {needle && (
            <span className="disc-term-chip" style={{ "--tone": "var(--violet)" } as CSSProperties}>
              <span aria-hidden>“</span>
              {q}
              <span aria-hidden>”</span>
            </span>
          )}
          <span className="disc-term-count">
            {classes.length} {copy.codes.matchMiddle} {codeHits} {copy.codes.matchAfter}
          </span>
          {needle && (
            <button type="button" className="disc-clear" onClick={clearTerm}>
              <span className="disc-clear-x" aria-hidden>
                ×
              </span>
              Clear
            </button>
          )}
        </div>
      </div>

      <section className="stack stack-4" style={{ marginBottom: 34 }}>
        <h2 className="t-h2" style={{ color: "var(--violet)" }}>
          {copy.codes.mechTitle}
        </h2>
        <p className="t-body">{copy.codes.mechBody}</p>
        {classes.length === 0 ? <p className="t-meta">{copy.codes.noMechanisms}</p> : (
          <div className="stack stack-5">
            {classes.map((f) => (
              <ClassCard key={f.id} f={f} />
            ))}
          </div>
        )}
      </section>

      <hr className="rule" />

      <section className="stack stack-4" style={{ marginTop: 34 }}>
        <h2 className="t-h2" style={{ color: "var(--warn)" }}>
          {copy.codes.brandTitle}
        </h2>
        <p className="t-body">
          {copy.codes.honestBefore} {unconfirmed} {copy.codes.honestMiddle} {codeCount}{" "}
          {copy.codes.honestAfter}
        </p>

        {/*
          The brand strip is the index into the tables below: six formats, six doors, each
          carrying the number of codes it actually lists after filtering. Only the groups
          that survived the term are offered, so an anchor never points at nothing.
        */}
        {groups.length > 0 && (
          <nav aria-label={copy.codes.brandTitle} className="tabbox disc-flex" style={{ marginTop: 4 }}>
            {groups.map((g) => (
              <a
                key={g.id}
                href={`#group-${g.id}`}
                className="tab"
                style={{ "--tone": "var(--warn)" } as CSSProperties}
              >
                {g.brand}
                <span className="tab-count">{g.codes.length}</span>
              </a>
            ))}
          </nav>
        )}

        <div className="stack stack-5">
          {groups.map((g) => (
            <article data-reveal key={g.id} id={`group-${g.id}`} className="card-plain disc-anchor">
              <div className="disc-flex guide-card-head" style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "baseline" }}>
                <h3 className="t-h3">{g.brand}</h3>
                <span className="t-meta">{g.format}</span>
              </div>

              <p className="t-sm" style={{ marginTop: 10 }}>
                <strong style={{ color: "var(--text)" }}>{copy.codes.groupWhereTitle} </strong>
                {g.where}
              </p>
              <p className="t-sm" style={{ marginTop: 6 }}>
                {rich(g.note)}
              </p>

              <div className="stack stack-2" style={{ marginTop: 14 }}>
                <h4 className="t-kicker" style={{ "--tone": "var(--volt)" } as CSSProperties}>
                  {copy.codes.groupQuickTitle}
                </h4>
                <ul className="list t-sm" style={{ maxWidth: "none" }}>
                  {g.quickRead.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ul>
              </div>

              {/*
                The table is wider than a phone and is meant to stay that way, but the
                scroll belongs in this box and not on the document. It is focusable so the
                region is reachable without a pointer, and labelled from the column
                headings rather than from a new sentence.
              */}
              <div
                className="code-scroll"
                tabIndex={0}
                role="region"
                aria-label={`${g.brand} — ${copy.codes.tableCode} / ${copy.codes.tableMeaning} / ${copy.codes.tableTest}`}
                style={{ marginTop: 16 }}
              >
                <table className="code-table">
                  <thead>
                    <tr>
                      <th>{copy.codes.tableCode}</th>
                      <th>{copy.codes.tableMeaning}</th>
                      <th>{copy.codes.tableTest}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {g.codes.map((c) => {
                      const f = c.test ? faultClasses.find((x) => x.id === c.test) : undefined;
                      const shown = open === `${g.id}/${c.code}`;
                      return (
                        <tr key={c.code} className={shown ? "is-open" : undefined}>
                          <td
                            className="t-num"
                            data-sev={f ? f.severity : undefined}
                            style={
                              {
                                color: f ? f.tone : "var(--text)",
                                whiteSpace: "nowrap",
                              } as CSSProperties
                            }
                          >
                            {c.code}
                          </td>
                          <td>
                            {c.meaning ? (
                              <>
                                {c.meaning}{" "}
                                <span className="t-meta">
                                  — {copy.codes.sourcedWord} {c.source ?? copy.codes.sourcedFallback}
                                </span>
                              </>
                            ) : c.likely ? (
                              <>
                                <b style={{ color: "var(--warn-soft)" }}>{copy.codes.likelyWord}</b>{" "}
                                {rich(c.likely)}{" "}
                                <span className="t-meta">{copy.codes.likelyTail}</span>
                              </>
                            ) : (
                              <span style={{ color: "var(--warn-soft)" }}>
                                {copy.codes.unconfirmedText}
                              </span>
                            )}
                          </td>
                          <td>
                            {f ? (
                              <button
                                type="button"
                                className="linkish t-sm"
                                style={{ color: f.tone, maxWidth: "none" }}
                                onClick={() => setOpen(shown ? null : `${g.id}/${c.code}`)}
                              >
                                {shown ? copy.codes.hideWord : copy.codes.showWord} the{" "}
                                {f.name.toLowerCase()} {copy.codes.checksWord}
                              </button>
                            ) : (
                              <Link to="/diagnose" className="linkish t-sm" style={{ maxWidth: "none" }}>
                                {copy.codes.wizardCta}
                              </Link>
                            )}
                            {shown && f && (
                              <ol className="list t-sm" style={{ marginTop: 8, maxWidth: "none" }}>
                                {f.checks.slice(0, 3).map((s) => (
                                  <li key={s}>{s}</li>
                                ))}
                              </ol>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </article>
          ))}
          {groups.length === 0 && <p className="t-meta">{copy.codes.noBrands}</p>}
        </div>
      </section>

      <hr className="rule" />

      <section className="card-plain stack stack-2" style={{ marginTop: 34, marginBottom: 20 }}>
        <h2 className="t-h2">{copy.codes.gotTitle}</h2>
        <p className="t-body">
          {copy.codes.gotBody} {site.brands.map((b) => b.name).join(", ")}.
        </p>
        <div className="disc-flex guide-card-actions" style={{ display: "flex", gap: 9, flexWrap: "wrap" }}>
          <Link to="/service" className="btn btn-primary">
            {copy.codes.gotCta}
          </Link>
          <Link to="/library" className="btn btn-ghost">
            {copy.codes.gotCtaGhost}
          </Link>
        </div>
      </section>
    </div>
  );
}
