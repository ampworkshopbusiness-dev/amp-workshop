import type { ReactNode } from "react";
import type { Cause, CheckKind, Severity, DiyLevel } from "../../data/types";
import { copy } from "../../data/copy";

/**
 * Tints only - the words come from `copy.labels`, read at render time so a
 * published change shows up without a rebuild. A color stays here because a
 * mistyped one renders as nothing rather than as wrong text.
 */
/* One accent family: severity rises by brightness inside cyan/blue, not by hue shift. */
const SEVERITY_TONE: Record<Severity, string> = {
  cosmetic: "var(--muted-2)",
  minor: "var(--info)",
  moderate: "var(--volt)",
  serious: "var(--volt-hi)",
  dangerous: "var(--volt-soft)",
};

const KIND_ICON: Record<CheckKind, string> = {
  look: "◉",
  listen: "♪",
  feel: "✥",
  measure: "⎍",
  swap: "⇄",
  spec: "≡",
};

export function Chip({
  children,
  color,
  solid = false,
}: {
  children: ReactNode;
  color?: string;
  solid?: boolean;
}) {
  return (
    <span
      className="chip"
      style={
        color
          ? {
              color: color,
              borderColor: `color-mix(in oklab, ${color} 40%, transparent)`,
              background: solid ? color : `color-mix(in oklab, ${color} 12%, var(--well-deep))`,
              ...(solid ? { color: "var(--bg)" } : null),
            }
          : undefined
      }
    >
      {children}
    </span>
  );
}

export function SeverityChip({ severity }: { severity: Severity }) {
  return <Chip color={SEVERITY_TONE[severity]}>{copy.labels.severity[severity]}</Chip>;
}

export function DiyChip({ level }: { level: DiyLevel }) {
  return <Chip>{copy.labels.diy[level]}</Chip>;
}

/**
 * The kind of check a step asks for: look, listen, feel, measure.
 *
 * Sizes live in `src/styles/shell.css` because this used to ask for 11px, which is under
 * the 12px floor the spec sets for any text at all - and it is the label on a step the
 * reader has to follow at a bench, in daylight, on a phone.
 */
export function KindBadge({ kind }: { kind: CheckKind }) {
  return (
    <span className="awsh-kind">
      <span aria-hidden className="awsh-kind-glyph">
        {KIND_ICON[kind]}
      </span>
      {copy.labels.kind[kind]}
    </span>
  );
}

/**
 * A fit bar. `soft` replaces the percentage with a word, for a reading that cleared the
 * bar on one thin hit: the bar still shows how the suspects compare, but it stops
 * pretending a shared syllable was measured.
 *
 * The fill moves with `scaleX`, not `width`, so a list of them that re-grades as the
 * reader types is a compositor job rather than a layout one. The accent itself stays
 * inline: it is a symptom hue off `src/data/categories.ts`, not a choice this component
 * gets to make.
 */
export function ConfidenceBar({
  value,
  accent,
  soft,
}: {
  value: number;
  accent: string;
  soft?: string;
}) {
  const pct = Math.round(value * 100);
  return (
    <div className="awsh-conf">
      <div className="awsh-conf-track">
        <div
          className="awsh-conf-fill"
          style={{ background: accent, transform: `scaleX(${Math.max(0.03, value)})` }}
        />
      </div>
      <span className={soft ? "awsh-conf-val is-word" : "awsh-conf-val"}>
        {soft ?? `${pct}%`}
      </span>
    </div>
  );
}

export function severityOf(cause: Cause) {
  return SEVERITY_TONE[cause.severity];
}
