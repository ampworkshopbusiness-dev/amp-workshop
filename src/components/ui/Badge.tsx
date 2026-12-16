import type { ReactNode } from "react";
import type { Cause, CheckKind, Severity, DiyLevel } from "../../data/types";
import { copy } from "../../data/copy";

/**
 * Tints only - the words come from `copy.labels`, read at render time so a
 * published change shows up without a rebuild. A color stays here because a
 * mistyped one renders as nothing rather than as wrong text.
 */
const SEVERITY_TONE: Record<Severity, string> = {
  cosmetic: "var(--muted-2)",
  minor: "var(--green)",
  moderate: "var(--warn)",
  serious: "var(--warn)",
  dangerous: "var(--danger)",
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

export function KindBadge({ kind }: { kind: CheckKind }) {
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        fontSize: 11,
        fontWeight: 700,
        letterSpacing: "0.06em",
        textTransform: "uppercase",
        color: "var(--volt)",
        fontFamily: "var(--font-mono)",
      }}
    >
      <span aria-hidden style={{ fontSize: 12 }}>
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
    <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
      <div
        style={{
          flex: 1,
          height: 5,
          borderRadius: 99,
          background: "var(--raise)",
          overflow: "hidden",
          minWidth: 54,
        }}
      >
        <div
          style={{
            width: `${Math.max(3, pct)}%`,
            height: "100%",
            background: accent,
            borderRadius: 99,
            transition: "width .42s cubic-bezier(.22,1,.36,1)",
          }}
        />
      </div>
      <span
        style={{
          fontFamily: "var(--font-mono)",
          fontSize: 11.5,
          color: "var(--muted)",
          minWidth: soft ? 62 : 30,
          textAlign: "right",
        }}
      >
        {soft ?? `${pct}%`}
      </span>
    </div>
  );
}

export function severityOf(cause: Cause) {
  return SEVERITY_TONE[cause.severity];
}
