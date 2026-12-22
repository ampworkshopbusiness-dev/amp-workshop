import type { CSSProperties } from "react";
import { Link } from "react-router-dom";
import { WorthBadge, WorthBoard, useNetWorth } from "../components/ui/Rating";
import { BANDS, levelOf } from "../config/rating";
import { pageMeta } from "../config/pages";
import { copy } from "../data/copy";
import { useWallet } from "../lib/wallet";
import { useSeo } from "../lib/useSeo";

export function Ranking() {
  useSeo(pageMeta("/ranking"));
  const c = copy.ranking;
  const { earned } = useWallet();
  const worth = useNetWorth();
  const level = levelOf(worth);
  const next = BANDS[level + 1];
  const from = BANDS[level].from;
  const show = (n: number) => n.toLocaleString("en-US");
  return (
    <div className="page-narrow ranking">
      <header>
        <h1 className="t-page">{c.h1}</h1>
        <p className="t-lead">{c.lead}</p>
      </header>
      <section className="ranking-you" style={{ "--band": BANDS[level].color } as CSSProperties}>
        <h2 className="t-h3">
          {c.yours}: {c.levels[level]}
        </h2>
        <WorthBadge worth={worth} big />
        <span className="ranking-bar" aria-hidden="true">
          <i style={{ transform: `scaleX(${next ? (worth - from) / (next.from - from) : 1})` }} />
        </span>
        <p className="muted">{next ? `${show(next.from - worth)}${c.nextTail}` : c.top}</p>
        <Link to="/labs" className="btn btn-primary">
          {c.cta}
        </Link>
      </section>
      <section>
        <h2 className="t-h3">{c.board}</h2>
        <WorthBoard />
      </section>
      <section>
        <h2 className="t-h3">{c.how}</h2>
        <ul className="ranking-lines">
          <li>
            <span>{c.earned}</span>
            <b>{show(earned)}</b>
          </li>
          <li>
            <span>{c.owned}</span>
            <b>{show(worth - earned)}</b>
          </li>
        </ul>
        <p className="muted">{c.howBody}</p>
      </section>
    </div>
  );
}
