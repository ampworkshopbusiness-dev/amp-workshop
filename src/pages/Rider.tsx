import { Link } from "react-router-dom";
import { CardEditor } from "../components/ui/CardEditor";
import { CornerTabs } from "../components/ui/CornerTabs";
import { BadgeWall } from "../components/ui/Profile";
import { pageMeta } from "../config/pages";
import { copy } from "../data/copy";
import { useRideStats } from "../lib/rideStats";
import { useSeo } from "../lib/useSeo";

/** The rider's own card: how it looks, and every badge there is to wear on it. */
export function Rider() {
  useSeo(pageMeta("/rider"));
  const c = copy.ranking;
  const stats = useRideStats();
  return (
    <div className="page-narrow rider-page">
      <CornerTabs />
      <header className="pg-head">
        <h1 className="t-page">{c.editor.title}</h1>
        <p className="t-lead">{c.editor.lead}</p>
      </header>
      <CardEditor />
      <section>
        <h2 className="t-h2">{c.badgesTitle}</h2>
        <BadgeWall stats={stats} />
      </section>
      <Link to="/ranking" className="btn btn-ghost">
        {copy.account.ride.cta}
      </Link>
    </div>
  );
}
