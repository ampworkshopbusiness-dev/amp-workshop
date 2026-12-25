import { useState, type CSSProperties } from "react";
import { DEEDS, deedExp } from "../../config/deeds";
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
};

/** Everything to be earned around the site, outside the game. */
export function DeedWall() {
  const c = copy.ranking.deeds;
  const log = useDeeds();
  const [show, setShow] = useState<Show>("all");
  const all = DEEDS.map((d) => ({ d, n: deedCount(log, d) }));
  const open = all.filter((x) => x.n >= x.d.goal).length;
  const rows = all.filter((x) => show === "all" || (show === "open") === x.n >= x.d.goal);
  return (
    <div className="badge-box">
      <ShowPick show={show} count={{ all: all.length, open, locked: all.length - open }} onPick={setShow} label={c.site} />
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
              note={`${done ? c.done : `${n}${copy.ranking.of}${d.goal}`}${exp ? `, ${exp} ${copy.ranking.profile.exp}` : ""}`}
            >
              <span className="tier-bar" aria-hidden="true">
                <i style={{ "--tier": tierColor(d.tier), "--p": n / d.goal } as CSSProperties} />
              </span>
            </MedalCard>
          );
        })}
      </ul>
      <p className="muted">{c.note}</p>
    </div>
  );
}
