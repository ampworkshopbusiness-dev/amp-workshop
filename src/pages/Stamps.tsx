import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { copy } from "../data/copy";
import { pageMeta } from "../config/pages";
import { useSeo } from "../lib/useSeo";
import { fetchMembership, type MembershipStatus } from "../lib/membership";
import { useBike } from "../lib/customer";
import { StampCardSection } from "../components/money/StampCard";

export function Stamps() {
  useSeo(pageMeta("/stamps"));
  const bike = useBike();
  const [membership, setMembership] = useState<MembershipStatus | null>(null);
  const [checking, setChecking] = useState(!bike.code);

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
      <header style={{ marginBottom: 20 }}>
        <h1 className="t-page">{copy.stamps.title}</h1>
        <p className="t-lead" style={{ marginTop: 10 }}>
          {copy.stamps.lead}
        </p>
        <div className="stamp-page-actions">
          <Link to="/account" className="btn btn-ghost">
            {copy.stamps.accountCta}
          </Link>
          <Link to="/passes" className="btn btn-ghost">
            {copy.stamps.membershipCta}
          </Link>
        </div>
      </header>

      {checking && !bike.code ? (
        <p className="stamp-loading">{copy.stamps.loading}</p>
      ) : (
        <StampCardSection code={bike.code} identity={membership?.email || membership?.signedInAs || ""} />
      )}
    </div>
  );
}
