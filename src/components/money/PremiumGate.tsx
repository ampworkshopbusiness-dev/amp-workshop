import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { MemberLock } from "./MemberBar";
import { rich } from "../ui/Rich";
import { copy } from "../../data/copy";
import { fetchMember, memberHint, type MemberStatus } from "../../lib/membership";

/**
 * Entitlement for the paid procedure text.
 *
 * The cookie is httpOnly and server-signed, so this hook cannot read or forge it - it
 * only asks `/api/entitlement` whether the browser has one, and the server re-checks
 * the Stripe subscription behind it. The local hint is a paint optimisation, not a
 * credential: it stops a paying member seeing the paywall for a few hundred
 * milliseconds while that request is in flight.
 *
 * This is still presentation, not access control. The premium cause text ships in the
 * bundle because the guide data is imported by the app; moving those payloads behind an
 * authenticated endpoint is the follow-up that makes the gate real. The membership
 * being sold here buys the work, the support and the discount, and the copy says so.
 */
export function useEntitlement() {
  const [member, setMember] = useState<MemberStatus>(() => ({ active: memberHint() }));
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const next = await fetchMember(true);
    setMember(next);
    setLoading(false);
    return next;
  }, []);

  useEffect(() => {
    let live = true;
    void fetchMember().then((next) => {
      if (!live) return;
      setMember(next);
      setLoading(false);
    });
    /* The ride's sandbox code opens membership mid-page. */
    const onChange = () => void refresh();
    window.addEventListener("amp:member", onChange);
    return () => {
      live = false;
      window.removeEventListener("amp:member", onChange);
    };
  }, [refresh]);

  return { member, unlocked: member.active, loading, refresh };
}

export function PremiumGate({
  title,
  blurb,
  priceUsd = 12,
}: {
  title: string;
  blurb: string;
  priceUsd?: number;
}) {
  const { unlocked, loading } = useEntitlement();

  if (unlocked) return null;

  /*
   * The locked state says three things and nothing else: what is behind the line, what it
   * costs, and how it opens. The pass price is the plan's real price from the caller, and
   * there is no timer, no "offer ends", no blurred preview of the text - a rider who can't
   * afford it should leave knowing exactly what they missed.
   */
  return (
    <div className="panel fl-gate member-panel">
      <div className="fl-gate-head">
        <div className="fl-gate-id">
          <span className="member-bar-mark">
            <MemberLock size={17} />
          </span>
          <strong className="fl-gate-title">{title}</strong>
        </div>
        <span className="chip fl-gate-price">
          {copy.gate.passChipBefore}
          {priceUsd}
          {copy.gate.passChipAfter}
        </span>
      </div>
      <p className="fl-gate-body">{rich(blurb)}</p>
      <div className="fl-gate-actions">
        <Link to="/passes" className="btn member-btn">
          {copy.gate.openCta}
        </Link>
        {loading ? <span className="fl-gate-checking">{copy.gate.checkingNote}</span> : null}
      </div>
      <p className="fl-gate-status">
        {copy.gate.memberNote} {copy.gate.offlineNote}
      </p>
    </div>
  );
}
