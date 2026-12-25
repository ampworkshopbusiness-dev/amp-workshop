import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { CornerTabs } from "../components/ui/CornerTabs";
import { copy } from "../data/copy";
import { pageMeta } from "../config/pages";
import { useSeo } from "../lib/useSeo";
import { fetchMembership, type MembershipStatus } from "../lib/membership";
import { useBike } from "../lib/customer";
import { StampPreview3D } from "../components/money/StampPreview3D";
import { StampCardSection } from "../components/money/StampCard";

export function Stamps() {
  useSeo(pageMeta("/stamps"));
  const location = useLocation();
  const bike = useBike();
  const [membership, setMembership] = useState<MembershipStatus | null>(null);
  const [checking, setChecking] = useState(!bike.code);

  /*
   * /passes links here with `?from=passes`, because that visitor was choosing between plans
   * seconds ago and needs the page to say what it is. A code typed into the address bar, or
   * the account page's plain link, has no param and gets the general wording - the param is
   * decoration, never a gate: the card itself comes from the code and the cookie alone.
   */
  const fromPasses = new URLSearchParams(location.search).get("from") === "passes";

  useEffect(() => {
    let active = true;
    void fetchMembership()
      .then((value) => {
        if (active) setMembership(value);
      })
      .catch(() => {
        if (active) setMembership({ active: false, periodEnd: 0, cancelAtPeriodEnd: false, canChange: false, expiresInDays: 0, configured: false });
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="page-narrow stamp-page">
      <CornerTabs />
      <header className="pg-head">
        <h1 className="t-page">{copy.stamps.title}</h1>
        <p className="t-lead">
          {copy.stamps.lead}
        </p>
        {/* Whichever page they came from is the first way back, and the other one stays in reach. */}
        <div className="stamp-page-actions">
          {fromPasses ? (
            <>
              <Link to="/passes" className="btn btn-ghost">
                {copy.stamps.membershipCta}
              </Link>
              <Link to="/account" className="btn btn-ghost">
                {copy.stamps.accountCta}
              </Link>
            </>
          ) : (
            <>
              <Link to="/account" className="btn btn-ghost">
                {copy.stamps.accountCta}
              </Link>
              <Link to="/passes" className="btn btn-ghost">
                {copy.stamps.membershipCta}
              </Link>
            </>
          )}
        </div>
      </header>

      {checking && !bike.code ? (
        <p className="stamp-loading">{copy.stamps.loading}</p>
      ) : (
        <StampCardSection code={bike.code} identity={membership?.email || membership?.signedInAs || ""} />
      )}
      {!checking && !bike.code && !membership?.email && !membership?.signedInAs && (
        <section className="stamp-try" aria-labelledby="stamp-try-title">
          <div className="sec-head" style={{ marginBottom: 0 }}>
            <h2 id="stamp-try-title">{copy.stamps.tryTitle}</h2>
            <p>{copy.stamps.tryBody}</p>
          </div>
          <StampPreview3D />
        </section>
      )}
    </div>
  );
}
