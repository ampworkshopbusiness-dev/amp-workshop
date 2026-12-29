import { DEEDS } from "../../config/deeds";
import { deedDone, useDeeds } from "../../lib/deeds";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { BADGES, badgeTier, extraRollChance, placeBand } from "../../config/progress";
import { copy } from "../../data/copy";
import { buildScore } from "../../lib/buildScore";
import { usePlannedBuild } from "../../lib/savedBuild";
import { progressNow, useMyProfile } from "../../lib/progress";
import { Badge, CardSpot, Face, Bands, GearScore, LevelBar } from "./Profile";
import { LevelMark, Rk } from "./Medal";
import { usePlace } from "../../lib/riders";
import { racers } from "../../data/racers";
import { Drawer } from "./Drawer";

const c = copy.ranking.hub;
const p = copy.ranking.profile;
const num = (n: number) => n.toLocaleString("en-US");

/** Where the rider stands, first thing on the Simulation tab. */
export function PlayerHub() {
  const log = useDeeds();
  const me = useMyProfile();
  const rank = usePlace(me.worth);
  const have = BADGES.filter((b) => badgeTier(b, me.stats) > 0).length;
  return (
    <section className="hub" data-theme={me.theme} data-member={me.member || undefined} aria-label={c.title}>
      <div className="hub-top">
        <div className="hub-level">
          <CardSpot p={me} className="hub-card" label={`${p.level} ${me.level}. ${c.showCard}`}>
            <LevelMark level={me.level} part={me.need ? me.into / me.need : 1} size={104} />
          </CardSpot>
          <div>
            <h2>
              <Link to="/rider">
                <Face p={me} />
                <span>{me.name}</span>
              </Link>
            </h2>
            <LevelBar p={me} />
          </div>
        </div>
        <dl>
          <Link to="/inventory">
            <dt>{p.gear}</dt>
            <dd>
              <GearScore score={me.gear} size="lg" live />
            </dd>
          </Link>
          <Link to="/ranking">
            <dt>{p.rank}</dt>
            <dd>
              <Rk at={placeBand(rank.place, rank.of)}>#{rank.place}</Rk>
              <small>
                {copy.ranking.of}
                {racers.length + 1}
              </small>
            </dd>
          </Link>
          <Link to="/achievements">
            <dt>{c.badges}</dt>
            <dd>
              {have + DEEDS.filter((d) => deedDone(log, d)).length}
              <small>
                {copy.ranking.of}
                {BADGES.length + DEEDS.length}
              </small>
            </dd>
          </Link>
        </dl>
        <div className="hub-worn">
          {me.worn.length ? me.worn.map((b) => <Badge key={b.id} id={b.id} stats={me.stats} size={46} />) : <span>{p.noBadges}</span>}
        </div>
      </div>
      <Drawer title={c.howShort}>
        <ul className="hub-how">
          {c.rules.map((r) => (
            <li key={r}>{r}</li>
          ))}
          <li>
            {c.rollBefore}
            {extraRollChance(me.level)}
            {c.rollAfter}
          </li>
        </ul>
        <Bands p={me} />
        <p className="hub-links">
          <Link to="/rider">{c.edit}</Link> <Link to="/achievements">{c.badgesAll}</Link>
        </p>
      </Drawer>
    </section>
  );
}

/** Level and gear score in one line, for the garage. */
export function GearStrip() {
  const me = useMyProfile();
  /* The bike on the stand, locked parts and all. The ride swaps those out, so its score can be lower. */
  const score = buildScore(usePlannedBuild());
  return (
    <Link to="/labs" className="gear-strip" aria-label={`${p.level} ${me.level}. ${p.gear} ${num(score)}. ${c.title}`}>
      <LevelMark level={me.level} part={me.need ? me.into / me.need : 1} size={46} />
      <GearScore score={score} live />
      <small>{score === me.gear ? p.gear : `${p.rides}${num(me.gear)}`}</small>
    </Link>
  );
}

/** What a ride did for the level, shown on the result cards. */
export function ExpGain({ from }: { from: { exp: number; level: number } }) {
  const me = useMyProfile();
  const [now] = useState(progressNow);
  const up = now.level > from.level;
  /* The button that takes the focus is further down, and would scroll the result out of sight. */
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => void box.current?.closest(".ride-pause-card")?.scrollTo(0, 0), []);
  return (
    <div ref={box} className="exp-gain" data-up={up || undefined}>
      <span>
        <b>{up ? `${c.levelUp} ${now.level}` : `${p.level} ${me.level}`}</b>
        <em>{`+${num(Math.max(0, now.exp - from.exp))} ${p.exp}`}</em>
      </span>
      <LevelBar p={me} />
      <LevelMark level={me.level} part={me.need ? me.into / me.need : 1} size={58} />
    </div>
  );
}
