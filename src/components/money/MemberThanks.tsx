import { useEffect, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { copy } from "../../data/copy";
import { fetchMembership } from "../../lib/membership";
import { rich } from "../ui/Rich";

const HUES = ["var(--n-blue)", "var(--n-pink)", "var(--n-amber)", "var(--n-green)", "var(--n-violet)", "var(--n-blue)"];
/** Where each bolt floats, in percent, with its size and its delay. */
const BOLTS = [[4, 16, 26, 0], [15, 78, 18, 1.1], [47, 8, 16, 2.2], [66, 84, 22, 0.6], [79, 18, 30, 1.7], [93, 66, 24, 2.8], [88, 90, 15, 3.4], [33, 92, 14, 2.5]];

/** The thank-you a member meets first, with every perk one tap away. */
export function MemberThanks({ plan, name, small = false }: { plan?: string | null; name?: string; small?: boolean }) {
  const [asked, setAsked] = useState("");
  const t = copy.passes;
  useEffect(() => {
    if (name !== undefined) return;
    let live = true;
    void fetchMembership()
      .then((m) => live && setAsked(m.signedInName ?? ""))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [name]);
  const first = (name ?? asked).trim().split(/\s+/)[0];
  const tier = plan === "yearly" ? t.tiers[2] : plan === "monthly" ? t.tiers[1] : null;
  const off = plan === "yearly" ? "15%" : plan === "monthly" ? "10%" : "";
  return (
    <section className={`thanks${small ? " is-small" : ""}`} aria-label={t.memberTitle}>
      <div className="thanks-bolts" aria-hidden>
        {BOLTS.map(([x, y, size, wait], i) => (
          <svg key={i} viewBox="0 0 32 32" style={{ left: `${x}%`, top: `${y}%`, width: size, color: HUES[i % 5], animationDelay: `${-wait}s` }}>
            <path d="M18.8 2.5 6.9 18.1h7.2l-1 11.4 12-15.7h-7.3l1-11.3Z" fill="currentColor" />
          </svg>
        ))}
      </div>
      <div className="thanks-words">
        {tier && <span className="thanks-plan">{t.memberPlan.replace("{plan}", tier.name)}</span>}
        <h2>{first ? t.memberHello.replace("{name}", first) : t.memberTitle}</h2>
        <p>{rich(t.memberBody)}</p>
        {!small && (
          <Link to="/account" className="btn btn-ghost">
            {t.manageCta}
          </Link>
        )}
      </div>
      {!small && (
        <ul className="thanks-perks">
          {t.memberPerks.map((perk, i) => (
            <li key={perk.title}>
              <Link to={perk.to} style={{ "--hue": HUES[i] } as CSSProperties}>
                <strong>{perk.title.replace("{off}", off || t.memberOffAny)}</strong>
                <span>{perk.body}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
