import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { copy } from "../../data/copy";

/** The one lock used wherever something needs a membership. */
export function MemberLock({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="4.5" y="10.5" width="15" height="10" rx="2.6" />
      <path d="M8 10.5V7.6a4 4 0 0 1 8 0v2.9" />
    </svg>
  );
}

/**
 * The gold bar. Gold appears on this site for one reason, membership, so a reader learns
 * it once. The moving edge and the passing sheen live in styles/refine.css and hold still
 * for readers who asked for less motion.
 */
export function MemberBar({ title, note, cta = copy.gate.openCta }: { title: ReactNode; note?: ReactNode; cta?: string }) {
  return (
    <Link to="/passes" className="member-bar">
      <span className="member-bar-mark">
        <MemberLock size={17} />
      </span>
      <span className="member-bar-words">
        <strong>{title}</strong>
        {note ? <span>{note}</span> : null}
      </span>
      <span className="member-bar-cta">{cta}</span>
    </Link>
  );
}
