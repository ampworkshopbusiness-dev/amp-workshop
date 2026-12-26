import { useEffect, useState } from "react";
import { CornerTabs } from "../components/ui/CornerTabs";
import { DeedWall } from "../components/ui/DeedWall";
import { BadgeWall } from "../components/ui/Profile";
import { DEEDS } from "../config/deeds";
import { pageMeta } from "../config/pages";
import { BADGES, BADGE_TIERS, badgeTier } from "../config/progress";
import { copy } from "../data/copy";
import { deedDone, useDeeds } from "../lib/deeds";
import { useMyStats } from "../lib/progress";
import { syncStats } from "../lib/rideStats";
import { useSeo } from "../lib/useSeo";

/** Every medal there is: seven tiers of each badge from the game, and the ones earned around the site. */
export function Achievements() {
  useSeo(pageMeta("/achievements"));
  const c = copy.ranking.deeds;
  const stats = useMyStats();
  const log = useDeeds();
  const [tab, setTab] = useState<"all" | "game" | "feats" | "site">("all");
  useEffect(() => void syncStats(), []);
  const tiers = BADGES.map((b) => badgeTier(b, stats));
  const done = DEEDS.filter((d) => deedDone(log, d));
  const sums: [string, number, number][] = [
    [c.total, tiers.filter((t) => t > 0).length + done.length, BADGES.length + DEEDS.length],
    [c.tiers, tiers.reduce((n, t) => n + t, 0), BADGES.length * BADGE_TIERS],
    [c.rare, tiers.filter((t) => t > 5).length + done.filter((d) => d.tier > 5).length, BADGES.length + DEEDS.filter((d) => d.tier > 5).length],
  ];
  return (
    <div className="page rider-page">
      <CornerTabs />
      <header className="pg-head">
        <h1 className="t-page">{c.h1}</h1>
        <p className="t-lead">{c.lead}</p>
      </header>
      <dl className="deed-sums">
        {sums.map(([label, n, of]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              {n}
              <small>
                {copy.ranking.of}
                {of}
              </small>
            </dd>
          </div>
        ))}
      </dl>
      <section>
        <div className="boards-tabs" role="group" aria-label={c.h1}>
          {(["all", "game", "feats", "site"] as const).map((k) => (
            <button key={k} type="button" aria-pressed={k === tab} onClick={() => setTab(k)}>
              {c[k]}
            </button>
          ))}
        </div>
        {tab === "all" || tab === "game" ? <BadgeWall stats={stats} /> : null}
        {tab === "all" || tab === "feats" ? <DeedWall feats /> : null}
        {tab === "all" || tab === "site" ? <DeedWall /> : null}
      </section>
    </div>
  );
}
