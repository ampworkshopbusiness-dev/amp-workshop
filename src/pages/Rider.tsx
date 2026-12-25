import { Link } from "react-router-dom";
import { CardEditor } from "../components/ui/CardEditor";
import { CornerTabs } from "../components/ui/CornerTabs";
import { pageMeta } from "../config/pages";
import { copy } from "../data/copy";
import { useSeo } from "../lib/useSeo";

/** The rider's own card: how it looks, and the badges worn on it. */
export function Rider() {
  useSeo(pageMeta("/rider"));
  const c = copy.ranking;
  return (
    <div className="page-narrow rider-page">
      <CornerTabs />
      <header className="pg-head">
        <h1 className="t-page">{c.editor.title}</h1>
        <p className="t-lead">{c.editor.lead}</p>
      </header>
      <CardEditor />
      <div className="rider-links">
        <Link to="/achievements" className="btn btn-primary">
          {c.hub.badgesAll}
        </Link>
        <Link to="/ranking" className="btn btn-ghost">
          {copy.account.ride.cta}
        </Link>
      </div>
    </div>
  );
}
