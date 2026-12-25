import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { BADGES, badgeTier, extraRollChance } from "../../config/progress";
import { copy } from "../../data/copy";
import { progressNow, useMyProfile } from "../../lib/progress";
import { BadgeMark, BadgeWall, LevelBar } from "./Profile";
import { placeOf } from "./Rating";
import { racers } from "../../data/racers";
import { Drawer } from "./Drawer";

const c = copy.ranking.hub;
const p = copy.ranking.profile;
const num = (n: number) => n.toLocaleString("en-US");

/** Where the rider stands, first thing on the Simulation tab. `brief` leaves the badge wall out where the page has its own. */
export function PlayerHub({ brief = false }: { brief?: boolean }) {
  const me = useMyProfile();
  const have = BADGES.filter((b) => badgeTier(b, me.stats) > 0).length;
  return (
    <section className="hub" data-theme={me.theme} data-member={me.member || undefined} aria-label={c.title}>
      <div className="hub-top">
        <div className="hub-level">
          <span className="hub-ring" style={{ "--p": me.need ? me.into / me.need : 1 } as CSSProperties}>
            <small>{p.level}</small>
            <b>{me.level}</b>
          </span>
          <div>
            <h2>{me.name}</h2>
            <LevelBar p={me} />
          </div>
        </div>
        <dl>
          <div>
            <dt>{p.gear}</dt>
            <dd>{num(me.gear)}</dd>
          </div>
          <Link to="/ranking">
            <dt>{p.rank}</dt>
            <dd>
              #{placeOf(me.worth).place}
              <small>
                {copy.ranking.of}
                {racers.length + 1}
              </small>
            </dd>
          </Link>
          <Link to="/ranking#badges">
            <dt>{c.badges}</dt>
            <dd>
              {have}
              <small>
                {copy.ranking.of}
                {BADGES.length}
              </small>
            </dd>
          </Link>
        </dl>
        <div className="hub-worn">
          {me.worn.length ? me.worn.map((b) => <BadgeMark key={b.id} id={b.id} tier={b.tier} size={46} />) : <span>{p.noBadges}</span>}
        </div>
      </div>
      <Drawer title={brief ? c.howShort : c.how}>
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
        {brief ? null : <BadgeWall stats={me.stats} />}
        <p className="hub-links">
          <Link to="/account#card">{c.edit}</Link>
        </p>
      </Drawer>
    </section>
  );
}

/** Level, bar and gear score in one line, for the garage. */
export function GearStrip() {
  const me = useMyProfile();
  return (
    <Link to="/labs" className="gear-strip" aria-label={`${p.level} ${me.level}. ${p.gear} ${num(me.gear)}. ${c.title}`}>
      <span>
        <small>{p.level}</small>
        <b>{me.level}</b>
      </span>
      <span className="lvl-track" aria-hidden="true">
        <i style={{ transform: `scaleX(${me.need ? me.into / me.need : 1})` }} />
      </span>
      <span>
        <small>{p.gear}</small>
        <b>{num(me.gear)}</b>
      </span>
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
    </div>
  );
}
