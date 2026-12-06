import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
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
    return () => {
      live = false;
    };
  }, []);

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

  return (
    <div
      className="panel"
      style={{
        padding: 18,
        borderColor: "color-mix(in oklab, var(--volt) 30%, var(--line))",
        background:
          "linear-gradient(180deg, color-mix(in oklab, var(--volt) 7%, var(--panel)), var(--panel))",
      }}
    >
      <div style={{ display: "flex", gap: 10, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
        <div style={{ display: "flex", gap: 9, alignItems: "center" }}>
          <span aria-hidden style={{ fontSize: 15 }}>
            ⌁
          </span>
          <strong style={{ fontSize: 14.5 }}>{title}</strong>
        </div>
        <span className="chip" style={{ borderColor: "var(--line)", color: "var(--volt)" }}>
          {copy.gate.passChipBefore}
          {priceUsd}
          {copy.gate.passChipAfter}
        </span>
      </div>
      <p className="muted" style={{ fontSize: 14.4, lineHeight: 1.7, margin: "9px 0 12px" }}>
        {rich(blurb)}
      </p>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <Link to="/passes" className="btn btn-primary">
          {copy.gate.openCta}
        </Link>
        {loading ? (
          <span className="muted" style={{ fontSize: 12.5 }}>
            {copy.gate.checkingNote}
          </span>
        ) : null}
      </div>
      <p className="muted" style={{ fontSize: 12.5, margin: "12px 0 0", lineHeight: 1.6 }}>
        {copy.gate.memberNote} {copy.gate.offlineNote}
      </p>
    </div>
  );
}
