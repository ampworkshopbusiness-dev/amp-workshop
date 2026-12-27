import type { CSSProperties } from "react";
import { copy } from "../../data/copy";
import { site } from "../../data";
import type { Symptom } from "../../data/types";
import { suggestFaults } from "../../engine/nlMatch";
import type { NlRead } from "../../engine/nlMatch";
import { initState, nextQuestion } from "../../engine/diagnose";
import { ConfidenceBar, DiyChip, SeverityChip, severityOf } from "../ui/Badge";
import { rich } from "../ui/Rich";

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

/** The plain-language note printed beside every result list. */
export const POSSIBLE_NOTE = copy.diagnose.possibleNote;

/** Digits only, for the tel: and sms: links. */
const phoneDigits = (site.contactPhone ?? "").replace(/\D/g, "");

/**
 * The small caps label the urgent banner opens with, same shape as the wizard's.
 */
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
      <p style={{ margin: 0, fontSize: "calc(14.8px * var(--text-scale))", lineHeight: 1.68, color: "var(--danger-soft)" }}>{g.urgentBody}</p>
    </div>
  );
}

/**
 * The closing line and direct line under every result list: if the rider is still not sure,
 * or the checks are beyond what they want to do themselves, they can call, text or email
 * the shop instead of guessing again. Uses the shop's real number and address. The lead is
 * a full sentence and the links are proper buttons, not helper-size text: this is the way
 * out for someone who is stuck, so it has to be easy to hit on a phone.
 */
export function AskDirectly() {
  return (
    <div className="qg-contact">
      <p className="qg-contact-lead">{copy.diagnose.askLead}</p>
      <div className="qg-contact-actions">
        {phoneDigits ? (
          <>
            <a className="qg-contact-link" href={`tel:${phoneDigits}`}>
              {copy.diagnose.askWays.call}
            </a>
            <a className="qg-contact-link" href={`sms:${phoneDigits}`}>
              {copy.diagnose.askWays.text}
            </a>
          </>
        ) : null}
        <a className="qg-contact-link" href={`mailto:${site.contactEmail}`}>
          {copy.diagnose.askWays.email}
        </a>
      </div>
    </div>
  );
}

export function QuickGuess({
  sentence,
  read,
  onPick,
  onQuery,
}: {
  sentence: string;
  read: NlRead;
  onPick: (s: Symptom, answers?: Record<string, string>) => void;
  /** Replaces the typed sentence with a more specific example when the first one was vague. */
  onQuery?: (q: string) => void;
}) {
  const suggestions = suggestFaults(read, MAX_SUGGESTIONS);
  if (!suggestions.length) return null;
  const g = copy.diagnose.guess;

  /* Two guides this close means the sentence fits both, so ask which one instead of guessing. */
  const rivals = read.paths.filter((p) => p.fit >= 0.8);
  const lead = read.best?.symptom;
  const first = lead && rivals.length < 2 && !suggestions[0].weak ? nextQuestion(lead, initState(lead)) : null;
  const vague = suggestions[0].weak && rivals.length < 2;

  return (
    <div className="qg-root" style={{ gap: 14 }}>
      {read.urgent && <UrgentBanner />}

      <section className="panel qg-panel" aria-label={g.kicker}>
        <GuessKicker text={g.kicker} />

        <p className="muted qg-quote" style={{ margin: "9px 0 0", lineHeight: 1.6 }}>
          {g.youBefore} <span style={{ color: "var(--text-2)" }}>&ldquo;{sentence}&rdquo;</span>
        </p>

        {read.fixed.length ? (
          <p className="muted qg-fixed">
            {g.fixedLead}{" "}
            {read.fixed.map(([from, to]) => (
              <span key={from}>
                <s>{from}</s> <b>{to}</b>{" "}
              </span>
            ))}
          </p>
        ) : null}

        {rivals.length > 1 ? (
          <div className="qg-ask">
            <h2>{g.closerTitle}</h2>
            <div>
              {rivals.map((p) => (
                <button key={p.symptom.id} type="button" onClick={() => onPick(p.symptom)}>
                  {p.symptom.title}
                </button>
              ))}
            </div>
          </div>
        ) : first && lead ? (
          <div className="qg-ask">
            <small>{g.askKicker}</small>
            <h2>{first.prompt}</h2>
            <div>
              {first.answers.map((a) => (
                <button key={a.id} type="button" onClick={() => onPick(lead, { [first.id]: a.id })}>
                  {a.label}
                </button>
              ))}
            </div>
          </div>
        ) : vague && onQuery ? (
          <div className="qg-ask">
            <h2>{g.vagueTitle}</h2>
            <div>
              {copy.diagnose.examples.slice(0, 5).map((ex) => (
                <button key={ex} type="button" onClick={() => onQuery(ex)}>
                  {ex}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <h2 className="qg-title">{g.resultsTitle}</h2>
        <p className="qg-possible">{POSSIBLE_NOTE}</p>

        {/* A weak match prints the word "possible" instead of a percentage: a number
            this soft reads as evidence when it is only a shared word. */}
        <ol className="qg-list">
          {suggestions.map((s, i) => (
            <li key={s.cause.id} className="qg-row">
              <h3 className="qg-row-name">
                <span className="qg-rank">{i + 1}</span>
                {s.cause.name}
              </h3>
              <p className="qg-sum">{rich(s.cause.summary)}</p>
              <div className="qg-facts">
                <SeverityChip severity={s.cause.severity} />
                <DiyChip level={s.cause.diyLevel} />
                <span>{s.cause.timeEst}</span>
              </div>
              <ConfidenceBar
                value={s.chance}
                accent={severityOf(s.cause)}
                soft={s.weak ? g.weakLabel : undefined}
              />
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

        <details className="ds-disclosure qg-foot-note">
          <summary>{g.chanceTitle}</summary>
          <p className="muted" style={{ margin: 0, padding: "0 16px 14px", lineHeight: 1.6 }}>
            {g.chanceNote}
          </p>
        </details>
        <AskDirectly />
      </section>
    </div>
  );
}
