import { CornerTabs } from "../components/ui/CornerTabs";
import { useEffect, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { StatBoards } from "../components/ui/Boards";
import { PlayerHub } from "../components/ui/PlayerHub";
import { Rk } from "../components/ui/Medal";
import { StatValue } from "../components/ui/Profile";
import { usePlace } from "../lib/riders";
import { WorthBadge, useNetWorth } from "../components/ui/Rating";
import { placeBand } from "../config/progress";
import { BANDS, levelOf, type RideStats } from "../config/rating";
import { pageMeta } from "../config/pages";
import { copy } from "../data/copy";
import { useMyStats } from "../lib/progress";
import { syncStats } from "../lib/rideStats";
import { useWallet } from "../lib/wallet";
import { useSeo } from "../lib/useSeo";

const show = (n: number) => n.toLocaleString("en-US");
const clock = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, "0")}`;

/** The rider's own numbers first, then the levels, then everyone else. */
export function Ranking() {
  useSeo(pageMeta("/ranking"));
  const c = copy.ranking;
  const { earned } = useWallet();
  const stats = useMyStats();
  useEffect(() => void syncStats(), []);
  const worth = useNetWorth();
  const level = levelOf(worth);
  const next = BANDS[level + 1];
  const from = BANDS[level].from;
  const { place, of } = usePlace(worth);
  const lines: [string, string, keyof RideStats | null][] = [
    [c.topSpeed, stats.topMph ? `${stats.topMph.toFixed(1)} mph` : c.none, "topMph"],
    [c.wheelie, stats.wheelieFt ? `${Math.round(stats.wheelieFt).toLocaleString("en-US")} ft` : c.none, "wheelieFt"],
    [c.air, stats.airS ? `${stats.airS.toFixed(1)} s` : c.none, "airS"],
    [c.lap, stats.lapS ? clock(stats.lapS) : c.none, "lapS"],
    [c.dailies, show(stats.dailies), "dailies"],
    [c.earned, show(earned), null],
    [c.owned, show(worth - earned), null],
  ];
  return (
    <div className="page ranking">
      <CornerTabs />
      <h1 className="t-page">{c.h1}</h1>
      <PlayerHub />
      <section className="ranking-you" style={{ "--band": BANDS[level].color } as CSSProperties}>
        <div className="ranking-worth">
          <h2 className="t-h3">{c.yours}</h2>
          <WorthBadge worth={worth} big />
          <span className="ranking-bar" aria-hidden="true">
            <i style={{ transform: `scaleX(${next ? (worth - from) / (next.from - from) : 1})` }} />
          </span>
          <p className="muted">
            <b>{c.levels[level]}</b> {next ? `${show(next.from - worth)}${c.nextTail}` : c.top}
          </p>
        </div>
        <dl className="ranking-stats">
          <div className="is-rank">
            <dt>{c.rank}</dt>
            <dd>
              <Rk at={placeBand(place, of)}>#{place}</Rk>
              <small>
                {c.of}
                {of}
              </small>
            </dd>
          </div>
          {lines.map(([k, v, stat]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{stat ? <StatValue stat={stat} stats={stats} /> : v}</dd>
            </div>
          ))}
        </dl>
        <Link to="/labs" className="btn btn-primary">
          {c.cta}
        </Link>
      </section>
      <div className="ranking-rest">
        <section>
          <h2 className="t-h2">{c.board}</h2>
          <StatBoards />
        </section>
        <section>
          <h2 className="t-h2">{c.ladder}</h2>
          <ul className="ranking-ladder">
            {/* Highest rank first. */}
            {BANDS.map((b, i) => (
              <li key={b.from} data-now={i === level || undefined} style={{ "--band": b.color } as CSSProperties}>
                <i aria-hidden="true" />
                <span>{c.levels[i]}</span>
                <b>{i ? `${show(b.from)}${c.up}` : `${c.under}${BANDS[1].from}`}</b>
              </li>
            )).reverse()}
          </ul>
          <p className="muted">{c.lead} {c.howBody}</p>
        </section>
      </div>
    </div>
  );
}
