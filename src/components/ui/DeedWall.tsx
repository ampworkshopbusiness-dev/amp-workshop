import { useState, type CSSProperties } from "react";
import { DEEDS, deedExp, isFeat } from "../../config/deeds";
import { copy } from "../../data/copy";
import { deedCount, useDeeds } from "../../lib/deeds";
import { Medal, tierColor } from "./Medal";
import { MedalCard, ShowPick, type Show } from "./Profile";

const DAYS = "M5 6h14v14H5zM5 10h14M9 3v4M15 3v4M9 15l2 2 4-4";
/** One small line drawing per site achievement, on a 24 by 24 grid. */
export const DEED_GLYPH: Record<string, string> = {
  map: "M9 4L4 6v14l5-2 6 2 5-2V4l-5 2zM9 4v14M15 6v14",
  card: "M12 4a4 4 0 1 0 .1 0M4.5 20c1.5-4 4-6 7.5-6s6 2 7.5 6",
  build: "M14 5a4 4 0 0 0-5 5l-5 5 3 4 6-6a4 4 0 0 0 6-5l-3 2-3-2z",
  tour: "M12 3a9 9 0 1 0 .1 0M15.5 8.5l-2 5-5 2 2-5z",
  faults: "M10 4a6 6 0 1 0 .1 0M14.5 14.5L20 20M10 7.5v3M10 12.5h.1",
  days3: DAYS,
  labs: "M9 3h6M10 3v6L5 18a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3M7.5 15h9",
  night: "M19 14.5A8 8 0 0 1 9.5 5 8 8 0 1 0 19 14.5zM16 5h.1M20 8h.1",
  days7: DAYS,
  skins: "M12 3l9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5",
  egg: "M12 3c4 0 7 6 7 10.5a7 7 0 0 1-14 0C5 9 8 3 12 3zM6 11l3 2 3-2 3 2 3-2",
  days30: DAYS,
  member: "M4 8l4 4 4-7 4 7 4-4-2 11H6z",
  days100: DAYS,
  days365: DAYS,
  cooked: "M12 21a6 6 0 0 1-6-6c0-4 4-5 4-9 3 1 4 4 3.5 6 1 0 2-1 2-2 1.5 1.5 2.5 3 2.5 5a6 6 0 0 1-6 6z",
  empty: "M4 8h14v8H4zM18 11h2v2h-2M7 10.5v3",
  stock: "M12 5a7 7 0 1 0 .1 0M12 9.5a2.5 2.5 0 1 0 .1 0M12 2v3M12 19v3M2 12h3M19 12h3",
  rain: "M7 14a4 4 0 0 1 .5-8 5 5 0 0 1 9.5 1.5A3.5 3.5 0 0 1 17 14zM8 17l-1 3M12 17l-1 3M16 17l-1 3",
  redhot: "M12 4a8 8 0 1 0 .1 0M12 9a3 3 0 1 0 .1 0M12 6v1M17 12h1M6 12h1M12 17v1",
  warm: "M9 4a7 7 0 1 0 .1 0M9 8a3 3 0 1 0 .1 0M16 20h5M18 16h3M19 12h2",
  eyes: "M2.5 12C5 7.5 8.5 5.5 12 5.5s7 2 9.5 6.5C19 16.5 15.5 18.5 12 18.5S5 16.5 2.5 12zM12 9a3 3 0 1 0 .1 0",
  onewheel: "M7 14a3.5 3.5 0 1 0 .1 0M7 17l5-9 5-3M12 8l-1 6M18 4a2.5 2.5 0 1 0 .1 0",
  photo: "M4 8h4l1.5-3h5L16 8h4v11H4zM12 10a3.5 3.5 0 1 0 .1 0",
  streak: "M5 5h14M8 5v5a4 4 0 0 0 8 0V5M12 14v4M8 20h8M10 8h4",
  comeback: "M4 19V9M4 9l-2 3M4 9l2 3M10 19V13h4V7h4v12zM10 19h10",
  coast: "M12 4a8 8 0 1 0 .1 0M6.5 6.5l11 11",
  clean: "M12 3l8 3v6c0 5-3.5 7.5-8 9-4.5-1.5-8-4-8-9V6zM8.5 12l2.5 2.5 4.5-5",
  dark: "M9 6a6 6 0 0 1 0 12H5V6zM18 8h3M18 12h3M18 16h3M3 3l18 18",
  blind: "M3 10c3 4 6 5.5 9 5.5s6-1.5 9-5.5M6 14l-1.5 2.5M12 15.5v3M18 14l1.5 2.5",
};

/** Medals won once: around the site, or (`feats`) the one-off challenges in the ride game. */
export function DeedWall({ feats = false }: { feats?: boolean }) {
  const c = copy.ranking.deeds;
  const log = useDeeds();
  const [show, setShow] = useState<Show>("all");
  const all = DEEDS.filter((d) => isFeat(d) === feats).map((d) => ({ d, n: deedCount(log, d) }));
  const open = all.filter((x) => x.n >= x.d.goal).length;
  const rows = all.filter((x) => show === "all" || (show === "open") === x.n >= x.d.goal);
  return (
    <div className="badge-box">
      <ShowPick show={show} count={{ all: all.length, open, locked: all.length - open }} onPick={setShow} label={feats ? c.feats : c.site} />
      <ul className="badge-wall">
        {rows.map(({ d, n }) => {
          const done = n >= d.goal;
          const exp = deedExp(d);
          return (
            <MedalCard
              key={d.id}
              tier={done ? d.tier : 0}
              mark={<Medal glyph={DEED_GLYPH[d.id]} tier={done ? d.tier : 0} size={58} label={done ? c.done : copy.ranking.profile.lockedShort} />}
              name={c.list[d.id].name}
              what={c.list[d.id].what}
              sub={copy.ranking.profile.tiers[d.tier - 1]}
              note={`${done ? c.done : feats ? copy.ranking.profile.lockedShort : `${n}${copy.ranking.of}${d.goal}`}${exp ? `, ${exp} ${copy.ranking.profile.exp}` : ""}`}
            >
              <span className="tier-bar" aria-hidden="true">
                <i style={{ "--tier": tierColor(d.tier), "--p": n / d.goal } as CSSProperties} />
              </span>
            </MedalCard>
          );
        })}
      </ul>
      {feats ? null : <p className="muted">{c.note}</p>}
    </div>
  );
}
