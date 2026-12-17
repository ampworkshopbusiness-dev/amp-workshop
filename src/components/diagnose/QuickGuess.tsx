import { Link } from "react-router-dom";
import type { CSSProperties } from "react";
/* From `categories` rather than the `data` barrel, the same way `Parts.tsx` does it:
   this card only needs the site's own figures and the category accents, and the barrel
   drags the whole symptom corpus along with it. */
import { categoryById, site } from "../../data/categories";
import { copy } from "../../data/copy";
import type { Symptom } from "../../data/types";
import { advise } from "../../engine/nlMatch";
import type { Advice, NlRead } from "../../engine/nlMatch";
import { Chip, ConfidenceBar, DiyChip, SeverityChip, severityOf } from "../ui/Badge";
import { CategoryIcon } from "../ui/CategoryIcon";
import { Disclosure, PartLinkRow, rangeText } from "../money/Parts";
import { LeadForm } from "../money/LeadForm";
import { rich } from "../ui/Rich";

/**
 * What a typed sentence bought.
 *
 * The picker underneath filters titles for a substring, so "my talaria makes a strange
 * noise" used to answer with an empty list. This is the other half of that sentence: the
 * closest guide, the suspect the words point at, what it would cost either way, and the
 * one button that turns the guess into a ranking.
 *
 * Everything on it is a reading rather than a diagnosis, and it is labelled that way on
 * purpose - `nlMatch` scores words the rider chose, not tests they performed, so the
 * percentages here are the floor the guided checks start from. If a number on this card
 * ever reads as a verdict, the fix is the wording in `copy.diagnose.guess`, not a bolder
 * claim: a rider who acts on a wrong guess comes back with a worse bike.
 */

/** Three rows is what a phone shows before the booking route scrolls off. The guide has the rest. */
const MAX_PART_LINKS = 3;
/** Enough alternatives to show the sentence was ambiguous without turning into the full list. */
const MAX_OTHER_SUSPECTS = 3;

/**
 * The advice tints, and nowhere else.
 *
 * `advise()` returns a fact about the job; the color is how the card should feel about it,
 * which is presentation and belongs here. A mistyped token renders as nothing at all, so
 * the three of them stay next to the strings that name them in `copy.diagnose.guess.advice`.
 */
const ADVICE_TONE: Record<Advice, string> = {
  diy: "var(--volt)",
  "try-then-shop": "var(--warn)",
  shop: "var(--danger)",
};

/**
 * The classes, and why the type sizes left the markup.
 *
 * `qg-quote`, `qg-path` and `qg-note` carry the sizes; the inline styles on those lines now
 * hold only the spacing and the colour that are this card's own business. Six supporting
 * lines were hand-set between 12.8px and 13.5px, under the 14px body floor the December spec
 * sets, and a magic number in a `style` prop is the one size no one can raise in one place.
 * The rules live in `src/styles/discover.css` beside the rest of the card's geometry, which
 * is also where the 44px targets for the two actions and the parts rows are set - this card
 * renders inside another agent's page, so it owns its own floor instead of borrowing the
 * `.disc` scope. Nothing here changed a word, a hue, or what the card claims.
 *
 * The four section labels went `h4` to `h3` for the same reason they keep their inline
 * shape: the card's own ladder is a cause (`h2`) and its parts (`h3`), and a skipped level is
 * the one heading mistake a screen-reader user navigating by headings cannot work around.
 */

/** The small caps label each section of the card opens with, same shape as the wizard's. */
const sectionTitle = {
  /* 12px is the floor this site set for text, and it is the floor's own token: the label
     used to be cut at 11.5, and a bare `12` here is the same number nobody recorded. */
  fontSize: "var(--fs-label)",
  fontWeight: 700,
  letterSpacing: "0.08em",
  textTransform: "uppercase",
  margin: "0 0 8px",
} as const;

/**
 * The opener of a guess, exported because the picker's AI fallback needs the same one.
 *
 * Two answers of different provenance have to be told apart at a glance, which means the same
 * type and the same shape with different words - a second visual language of its own would be
 * the thing a rider learns to ignore.
 */
export function GuessKicker({ text, tone = "var(--muted)" }: { text: string; tone?: string }) {
  return <span className="t-kicker" style={{ "--tone": tone } as CSSProperties}>{text}</span>;
}

export function QuickGuess({
  sentence,
  read,
  onPick,
}: {
  sentence: string;
  read: NlRead;
  onPick: (s: Symptom) => void;
}) {
  const path = read.best;
  if (!path) return null;

  /* The engine orders a path by authored prior, which is right for the wizard. The number
     printed here is the chance, so the card runs by that instead - bars that go up and down
     for a reason the rider cannot see read as a bug rather than as a score. */
  const ranked = [...path.causes].sort((a, b) => b.chance - a.chance);
  const top = ranked[0];
  if (!top) return null;

  const { symptom } = path;
  const g = copy.diagnose.guess;
  const cat = categoryById.get(symptom.categoryId);
  const accent = cat?.accent ?? "var(--volt)";
  const tone = severityOf(top.cause);
  const advice = advise(top.cause);
  const adviceTone = ADVICE_TONE[advice];
  /* The booking route is the answer when the honest advice is a bench job, and whenever
     the sentence used one of the stop-riding words, whichever suspect it landed on. */
  const booking = advice === "shop" || read.urgent;
  /* A weak reading already prints "possible" where the percentage goes. The bench verdict has
     to carry the same grade or the card hedges in one line and commands the next; measured over
     the corpus that pair shows up on 109 of 3,575 readings. Urgency outranks it - "don't ride
     it" is correct whether the match was thin or not, and the route stays either way. */
  const adviceText = advice === "shop" && path.weak && !read.urgent ? g.adviceShopWeak : g.advice[advice];

  const others = ranked.filter((c) => c.cause.id !== top.cause.id).slice(0, MAX_OTHER_SUSPECTS);

  const parts = top.cause.fix?.parts ?? [];
  const hiddenParts = Math.max(0, parts.length - MAX_PART_LINKS);
  /* `rangeText` says "No parts needed" on a 0-0 estimate, which needs no price suffix. */
  const [costLo, costHi] = top.cause.costEstUsd;
  const s = site.service;

  const brands = read.brands
    .map((name) => site.brands.find((b) => b.name === name))
    .filter((b): b is (typeof site.brands)[number] => !!b);

  const context = [
    `${g.ctxYou} ${sentence}`,
    `${g.ctxPath} ${symptom.title}`,
    `${g.ctxSuspect} ${top.cause.name} (${top.cause.id})`,
  ].join("\n");

  return (
    <div className="qg-root" style={{ gap: 14 }}>
      {read.urgent && (
        <div
          className="panel"
          style={{
            padding: "14px 16px",
            borderColor: "color-mix(in oklab, var(--danger) 45%, transparent)",
            /* A flat bar and a dimmed field, not a wash: the same decision `index.css`
               made for `.card-tint`, and an alert has to survive a printer. */
            background: "var(--danger-dim)",
            boxShadow: "inset 3px 0 0 var(--danger)",
          }}
        >
          <span style={{ ...sectionTitle, color: "var(--danger)", display: "block" }}>{g.urgentTitle}</span>
          <p style={{ margin: 0, fontSize: 14.8, lineHeight: 1.68, color: "var(--danger-soft)" }}>{g.urgentBody}</p>
        </div>
      )}

      <section
        className="panel"
        style={{
          padding: 18,
          borderColor: `color-mix(in oklab, ${tone} 30%, var(--line))`,
        }}
        aria-label={g.kicker}
      >
        <GuessKicker text={g.kicker} tone={accent} />

        <p className="muted qg-quote" style={{ margin: "9px 0 0", lineHeight: 1.6 }}>
          {g.youBefore} <span style={{ color: "var(--text-2)" }}>&ldquo;{sentence}&rdquo;</span>
        </p>

        <p className="qg-path" style={{ margin: "14px 0 0", display: "flex", gap: 7, alignItems: "center", color: "var(--muted)" }}>
          <span style={{ color: accent, display: "inline-flex", flex: "none" }}>
            <CategoryIcon id={symptom.categoryId} size={16} />
          </span>
          <span>
            {g.pathBefore} <Link to={`/guide/${symptom.slug}`} style={{ color: accent, fontWeight: 600, textDecoration: "none" }}>{symptom.title}</Link>
          </span>
        </p>

        <h2 style={{ margin: "8px 0 0", fontSize: 20, fontWeight: 700, lineHeight: 1.3, letterSpacing: "-0.015em" }}>
          {top.cause.name}
        </h2>
        <p style={{ margin: "6px 0 0", fontSize: 15, lineHeight: 1.6, color: "var(--text-2)", fontWeight: 600 }}>
          {rich(top.cause.summary)}
        </p>

        <div style={{ marginTop: 12 }}>
          <ConfidenceBar value={top.chance} accent={tone} soft={path.weak ? g.weakLabel : undefined} />
        </div>
        <p className="muted qg-note" style={{ margin: "8px 0 0", lineHeight: 1.62, maxWidth: "64ch" }}>
          {g.chanceNote}
        </p>

        <div className="qg-actions" style={{ marginTop: 15 }}>
          <button type="button" className="btn btn-primary" onClick={() => onPick(symptom)}>
            {g.checksBefore} {symptom.questions.length} {g.checksAfter}
          </button>
          <Link to={`/guide/${symptom.slug}`} className="btn btn-ghost">
            {g.guideCta}
          </Link>
        </div>

        {/*
          The verdict on who holds the wrench is suppressed under an urgent reading, not
          appended to it. `advise()` only knows the fault, so a sentence about smoke would
          otherwise print "Yours, start with the cheapest check" three lines under "park the
          bike" - and the rider leaves with whichever instruction they liked better. The
          severity and tools chips below still say what kind of job it is.
        */}
        {!read.urgent && (
          <div
            className="qg-advice"
            style={{ marginTop: 16, "--tone": adviceTone } as CSSProperties}
          >
            <span style={{ ...sectionTitle, color: adviceTone, display: "block" }}>{g.adviceTitle}</span>
            <p style={{ margin: 0, fontSize: 14.6, lineHeight: 1.65, color: "var(--text-2)" }}>{adviceText}</p>
          </div>
        )}

        <div className="qg-chips" style={{ marginTop: 15 }}>
          <SeverityChip severity={top.cause.severity} />
          <DiyChip level={top.cause.diyLevel} />
          <Chip>{top.cause.timeEst}</Chip>
          <Chip color={accent}>
            {rangeText(top.cause.costEstUsd)}
            {costLo !== 0 || costHi !== 0 ? ` ${copy.diagnose.inParts}` : ""}
          </Chip>
        </div>

        <p className="muted qg-note" style={{ margin: "10px 0 0", lineHeight: 1.62, maxWidth: "66ch" }}>
          {g.benchBefore}
          {s.hourlyRateUsd}
          {g.benchRate}
          {s.calloutUsd} {g.benchFee} {s.dropoffTown} {g.benchDrop}
        </p>
        <p className="muted qg-note" style={{ margin: "6px 0 0", lineHeight: 1.62, maxWidth: "66ch" }}>
          {g.benchHours}
        </p>

        {parts.length > 0 && (
          <div style={{ marginTop: 16 }}>
            <h3 style={{ ...sectionTitle, color: "var(--muted)" }}>{g.partsTitle}</h3>
            <Disclosure />
            <div className="qg-parts" style={{ gap: 8 }}>
              {parts.slice(0, MAX_PART_LINKS).map((p) => (
                <PartLinkRow key={p.name} part={p} categoryId={symptom.categoryId} />
              ))}
            </div>
            {hiddenParts > 0 && (
              <p className="muted qg-note" style={{ margin: "9px 0 0", lineHeight: 1.6 }}>
                {g.partsMoreBefore} {hiddenParts} {g.partsMoreAfter}{" "}
                <Link to={`/guide/${symptom.slug}`} style={{ color: "var(--volt)", textDecoration: "none" }}>
                  {symptom.guideTitle}
                </Link>
              </p>
            )}
          </div>
        )}

        {others.length > 0 && (
          <div style={{ marginTop: 16 }}>
            <h3 style={{ ...sectionTitle, color: "var(--muted)" }}>{g.othersTitle}</h3>
            <ul className="qg-alt">
              {others.map((o) => (
                <li key={o.cause.id}>
                  <div style={{ fontSize: 14.4, fontWeight: 600, lineHeight: 1.4, marginBottom: 5 }}>{o.cause.name}</div>
                  <ConfidenceBar value={o.chance} accent={severityOf(o.cause)} soft={path.weak ? g.weakLabel : undefined} />
                </li>
              ))}
            </ul>
            <p className="muted qg-note" style={{ margin: "10px 0 0", lineHeight: 1.6 }}>
              {g.othersNote}
            </p>
          </div>
        )}

        {brands.length > 0 && (
          <div style={{ marginTop: 16, borderTop: "1px solid var(--line)", paddingTop: 14 }}>
            <h3 style={{ ...sectionTitle, color: "var(--muted)" }}>{g.brandKicker}</h3>
            <div className="qg-chips">
              {brands.map((b) => (
                <Chip key={b.id} color={accent}>
                  {b.name} - {b.kind}
                </Chip>
              ))}
            </div>
            <p className="muted qg-note" style={{ margin: "9px 0 0", lineHeight: 1.62 }}>
              {g.brandNote}{" "}
              <Link to="/service" style={{ color: "var(--volt)", textDecoration: "none" }}>
                {g.brandAskCta}
              </Link>
            </p>
          </div>
        )}
      </section>

      {booking && (
        <div>
          <h3 style={{ ...sectionTitle, color: "var(--muted)", margin: "0 0 4px" }}>{g.bookTitle}</h3>
          <p className="muted qg-note" style={{ margin: "0 0 10px", lineHeight: 1.62 }}>
            {g.bookNote}
          </p>
          <LeadForm symptomId={symptom.id} suspectId={top.cause.id} context={context} compact />
        </div>
      )}
    </div>
  );
}
