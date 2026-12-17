import type { CSSProperties } from "react";
import { copy } from "../../data/copy";
import type { Symptom } from "../../data/types";
import { suggestFaults } from "../../engine/nlMatch";
import type { NlRead } from "../../engine/nlMatch";
import { ConfidenceBar, severityOf } from "../ui/Badge";

/**
 * What a typed sentence bought.
 *
 * The search answers with faults, not with a guide. Five suspects, best first, each with
 * its percentage and one button that starts that guide's checks. The matching guide cards
 * sit below this panel in the picker; nothing here opens the guide text straight away.
 *
 * Everything on it is a reading rather than a diagnosis, and it is labelled that way on
 * purpose - `nlMatch` scores words the rider chose, not tests they performed, so the
 * percentages here are the floor the guided checks start from. If a number on this card
 * ever reads as a verdict, the fix is the wording in `copy.diagnose.guess`, not a bolder
 * claim: a rider who acts on a wrong guess comes back with a worse bike.
 */

/** Five faults is the whole answer: a long enough list to cover the plausible ones, short enough to read on a phone. */
const MAX_SUGGESTIONS = 5;

/**
 * The classes, and why the type sizes left the markup.
 *
 * `qg-quote` and `qg-note` carry the sizes, and the list geometry lives in
 * `src/styles/discover.css` beside the rest of this card's rules. The card renders inside
 * another agent's page, so it owns its own floor instead of borrowing the `.disc` scope;
 * that is also where the 44px target for each row's button is set.
 */

/** The small caps label the urgent banner opens with, same shape as the wizard's. */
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

/**
 * The stop-riding banner, exported because the picker shows it even when no guide matched
 * a dangerous word ("fire" clears no guide but still has to say park the bike).
 */
export function UrgentBanner() {
  const g = copy.diagnose.guess;
  return (
    <div
      className="panel"
      role="alert"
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
  );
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
  const suggestions = suggestFaults(read, MAX_SUGGESTIONS);
  if (!suggestions.length) return null;
  const g = copy.diagnose.guess;

  return (
    <div className="qg-root" style={{ gap: 14 }}>
      {read.urgent && <UrgentBanner />}

      <section className="panel qg-panel" aria-label={g.kicker}>
        <GuessKicker text={g.kicker} />

        <p className="muted qg-quote" style={{ margin: "9px 0 0", lineHeight: 1.6 }}>
          {g.youBefore} <span style={{ color: "var(--text-2)" }}>&ldquo;{sentence}&rdquo;</span>
        </p>

        <h2 className="qg-title">{g.resultsTitle}</h2>

        {/* Every row prints the percentage, never the "possible" word: the rider asked for a
            chance per fault, and the note under the list says what that number is. */}
        <ol className="qg-list">
          {suggestions.map((s, i) => (
            <li key={s.cause.id} className="qg-row">
              <h3 className="qg-row-name">
                <span className="qg-rank">{i + 1}</span>
                {s.cause.name}
              </h3>
              <ConfidenceBar value={s.chance} accent={severityOf(s.cause)} />
              <div className="qg-row-actions">
                <button
                  type="button"
                  className={i === 0 ? "btn btn-primary" : "btn btn-ghost"}
                  onClick={() => onPick(s.symptom)}
                >
                  {g.altChecksBefore} {s.symptom.questions.length} {g.altChecksAfter}
                </button>
              </div>
            </li>
          ))}
        </ol>

        <p className="muted qg-note qg-foot-note">{g.chanceNote}</p>
      </section>
    </div>
  );
}
