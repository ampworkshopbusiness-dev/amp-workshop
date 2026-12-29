import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { BADGES, BADGE_TIERS, BAND_COLORS, GEAR_BANDS, LEVEL_BANDS, TOP_PLACES, badgeSteps, badgeTier, gearBand, levelBand, placeBand, topShare } from "../../config/progress";
import { LOW_IS_BEST, type RideStats } from "../../config/rating";
import { copy } from "../../data/copy";
import { picSrc, usePlace, useStanding, type RiderProfile } from "../../lib/riders";
import type { Mark } from "./marks";
import { LevelMark, Medal, Rk, bandColor, tierColor } from "./Medal";
import { WorthBadge } from "./Rating";
import "../../styles/profile.css";

const c = copy.ranking.profile;
const num = (n: number) => Math.round(n).toLocaleString("en-US");
type Pt = [number, number];
const line = (pts: Pt[]) => `M${pts.map((p) => p.map((n) => n.toFixed(1)).join(" ")).join("L")}Z`;
const ring = (x: number, y: number, r: number, way = 1): Pt[] => Array.from({ length: 18 }, (_, i) => [x + r * Math.cos((way * i * Math.PI) / 9), y + r * Math.sin((way * i * Math.PI) / 9)]);
const BODY: Pt[] = [[3, 7.6], [10, 8.8], [13, 6.6], [15, 6.2], [13.9, 3.8], [15.3, 3.1], [17, 6.4], [19.4, 15.2], [17.7, 15.8], [15.4, 9.8], [13.8, 14.6], [9.6, 15.2], [5.7, 16.4], [5.3, 14.7], [8.6, 12.8], [8, 10.6], [3, 9.4]];
/** A solid dirt bike, tipped `deg` degrees about a point (nose up is negative) and shrunk to leave room for the scene. */
const bike = (deg: number, about: Pt, to: Pt, size = 0.86): string => {
  const [c1, s1] = [Math.cos((deg * Math.PI) / 180) * size, Math.sin((deg * Math.PI) / 180) * size];
  const turn = (pts: Pt[]) => line(pts.map(([x, y]) => [to[0] + (x - about[0]) * c1 - (y - about[1]) * s1, to[1] + (x - about[0]) * s1 + (y - about[1]) * c1]));
  return [BODY, ring(5.5, 15.5, 4.2), ring(5.5, 15.5, 2.2, -1), ring(18.5, 15.5, 4.2), ring(18.5, 15.5, 2.2, -1)].map(turn).join("");
};
const ROAD = "M2 20.5h20v1.8H2z";
const spark = (x: number, y: number, r: number) => line(Array.from({ length: 8 }, (_, i) => [x + (i % 2 ? r * 0.35 : r) * Math.cos((i * Math.PI) / 4), y + (i % 2 ? r * 0.35 : r) * Math.sin((i * Math.PI) / 4)]));
/** One picture per badge, on a 24 by 24 grid. Those that start with S are solid shapes. */
const GLYPH: Record<string, string> = {
  wheelie: `S${bike(-38, [5.5, 19.7], [7.5, 20.2])}${ROAD}`,
  stoppie: `S${bike(34, [18.5, 19.7], [16.5, 20.2])}${ROAD}`,
  peg: `S${bike(0, [12, 12], [12, 9.5])}${spark(9, 20, 3)}${spark(15.5, 20.5, 2.2)}`,
  sparks: `S${bike(-62, [5.5, 19.7], [10, 20], 0.8)}${spark(4.5, 19, 3.2)}${ROAD}`,
  air: `S${bike(-16, [12, 12], [12.5, 8.5], 0.8)}M2 22L15 22L15 17.5z`,
  speed: "SM12 4a10 10 0 0 0-9.5 13h4a6.2 6.2 0 0 1 11 0h4A10 10 0 0 0 12 4zM10.6 19.5L18 9l-4.3 12a1.8 1.8 0 0 1-3.1-1.5z",
  dirt: `S${bike(-8, [12, 12], [12, 8.5], 0.82)}M1 22c3-6 6-6 8-2 3-3 5-3 7 0 2-3 4-3 7 2z`,
  circuit: "M7 5h8a4 4 0 0 1 0 8h-4a3 3 0 0 0 0 6h7M5 3v18",
  strip: "SM4 2h2v20H4zM7 3h4v4H7zM15 3h4v4h-4zM11 7h4v4h-4zM19 7h3v4h-3zM7 11h4v4H7zM15 11h4v4h-4z",
  climb: "SM1 21L9 6l4 7 2.5-4L23 21zM9 1.5l5 2-5 2z",
  wins: "SM6 3h12v2h4c0 4-2 6-5 6.3A6 6 0 0 1 13.2 14v3H17v4H7v-4h3.8v-3A6 6 0 0 1 7 11.3C4 11 2 9 2 5h4z",
  miles: `SM12 22S4.5 14 4.5 9a7.5 7.5 0 0 1 15 0c0 5-7.5 13-7.5 13z${line(ring(12, 9, 3, -1))}`,
  daily: "SM4 4h3V2h2v2h6V2h2v2h3v4H4zM4 9.5h16V21H4zM10.5 18.8l6-6-1.3-1.3-4.7 4.7-2-2L7.2 15.5z",
  courier: "SM12 2l9 4.3-9 4.3-9-4.3zM2.5 8l8.7 4.2V22L2.5 17.8zM21.5 8v9.8L12.8 22v-9.8z",
  scrap: "SM14.5 3a5.5 5.5 0 0 0-5.8 7.3L2.5 16.5l5 5 6.2-6.2A5.5 5.5 0 0 0 21 9.5l-3.5 3-4-1-1-4z",
  gear: `S${line(Array.from({ length: 32 }, (_, i): Pt => { const r = i % 4 < 2 ? 10.5 : 7.8; const a = (i * Math.PI) / 16; return [12 + r * Math.cos(a), 12 + r * Math.sin(a)]; }))}${line(ring(12, 12, 3.6, -1))}`,
};

/** One of the game's badges, as a medal in its tier's color. */
export function BadgeMark({ id, tier, size = 40 }: { id: string; tier: number; size?: number }) {
  return <Medal glyph={GLYPH[id]} tier={tier} size={size} label={`${c.badges[id].name}, ${tier ? c.tiers[tier - 1] : c.locked}`} />;
}

/** A stat in the color of its place on the leaderboard: the place itself in the top five, a top percent below that. */
export function StatValue({ stat, stats, share = true }: { stat: keyof RideStats; stats: RideStats; share?: boolean }) {
  const at = useStanding(stat, stats);
  if (!at) return <>{statText(stat, stats)}</>;
  const band = placeBand(at.place, at.of);
  return (
    <span className="stat-v" style={{ "--tier": bandColor(band) } as CSSProperties}>
      <Rk at={band}>{statText(stat, stats)}</Rk>
      {share ? <small>{at.place <= TOP_PLACES ? `#${at.place}` : `${c.top}${topShare(at.place, at.of)}%`}</small> : null}
    </span>
  );
}

/** What a badge is for: every tier, what each takes, and the best so far. */
export function BadgeInfo({ id, stats, theirs = false }: { id: string; stats: RideStats; theirs?: boolean }) {
  const rule = BADGES.find((b) => b.id === id)!;
  const tier = badgeTier(rule, stats);
  return (
    <>
      <strong>{c.badges[id].name}</strong>
      <span>{c.badges[id].what}</span>
      <span className="badge-steps">
        {badgeSteps(rule).map(({ stat, v }, i) => (
          <span key={i} data-on={i < tier || undefined} style={{ "--tier": tierColor(i + 1) } as CSSProperties}>
            <i aria-hidden="true" />
            {c.tiers[i]}
            <b>{statText(stat, { ...stats, [stat]: v })}</b>
          </span>
        ))}
      </span>
      <small>
        {theirs ? c.theirBest : c.bestSoFar} {statText(rule.stat, stats)}
      </small>
    </>
  );
}

/** Pointing at a badge, tabbing to it or tapping it says what it is for. `children` replaces the plain badge when it sits in a button. */
export function Badge({ id, stats, size, theirs, children }: { id: string; stats: RideStats; size?: number; theirs?: boolean; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const mark = useRef<HTMLSpanElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  const tipId = useId();
  useEffect(() => {
    const box = tip.current;
    if (!open || !box || !mark.current) return;
    box.showPopover?.();
    const at = mark.current.getBoundingClientRect();
    const { offsetWidth: w, offsetHeight: h } = box;
    box.style.left = `${Math.max(8, Math.min(at.left + at.width / 2 - w / 2, innerWidth - w - 8))}px`;
    box.style.top = `${at.top - h - 8 > 8 ? at.top - h - 8 : Math.min(at.bottom + 8, innerHeight - h - 8)}px`;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !mark.current?.contains(e.target as Node)) setOpen(false);
    };
    addEventListener("pointerdown", close);
    addEventListener("keydown", close);
    addEventListener("scroll", close, true);
    return () => {
      removeEventListener("pointerdown", close);
      removeEventListener("keydown", close);
      removeEventListener("scroll", close, true);
    };
  }, [open]);
  const tier = badgeTier(BADGES.find((b) => b.id === id)!, stats);
  return (
    <span
      ref={mark}
      className="badge-spot"
      role={children ? undefined : "button"}
      tabIndex={children ? undefined : 0}
      aria-describedby={open ? tipId : undefined}
      onPointerEnter={(e) => e.pointerType === "mouse" && setOpen(true)}
      onPointerLeave={(e) => e.pointerType === "mouse" && setOpen(false)}
      onClick={() => setOpen(true)}
      onFocus={(e) => e.target.matches(":focus-visible") && setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      {children ?? <BadgeMark id={id} tier={tier} size={size} />}
      {open ? (
        <span ref={tip} id={tipId} role="tooltip" popover="manual" className="badge-tip">
          <BadgeInfo id={id} stats={stats} theirs={theirs} />
        </span>
      ) : null}
    </span>
  );
}

/**
 * Gear score: a cog in the color of its band, with the number in the same color. The ring round
 * the cog fills up towards the next color. A rider's own `mark` takes the cog's place. With `live` the
 * number counts up or down to a new one, with an arrow for which way it went.
 */
export function GearScore({ score, size = "md", mark, live = false }: { score: number; size?: "sm" | "md" | "lg"; mark?: Mark; live?: boolean }) {
  const { now, step, n } = useCount(score, live);
  const at = gearBand(score);
  const from = GEAR_BANDS[at];
  const next = GEAR_BANDS[at + 1];
  const name = c.tiers[at];
  return (
    <span className={`gs is-${size}`} data-band={at} data-mark={mark ? "" : undefined} style={{ "--gs": BAND_COLORS[at], "--mark": mark?.hue } as CSSProperties} title={next ? `${name}. ${c.nextColor}${num(next)}` : name}>
      <svg viewBox="0 0 40 40" aria-hidden="true">
        <circle className="gs-ring" cx="20" cy="20" r="17.5" pathLength="1" />
        <circle className="gs-fill" cx="20" cy="20" r="17.5" pathLength="1" strokeDasharray={`${next ? (score - from) / (next - from) : 1} 1`} />
        <path className="gs-cog" d={mark?.d ?? COG} />
      </svg>
      <Rk at={at}>{num(now)}</Rk>
      {step ? (
        <em key={n} className="gs-step" data-up={step > 0 || undefined} aria-hidden="true">
          {step > 0 ? "▲" : "▼"} {num(Math.abs(step))}
        </em>
      ) : null}
      <span className="sr-only">{name}</span>
    </span>
  );
}
/** A number on its way to `to`, and how far it last moved. */
function useCount(to: number, live: boolean): { now: number; step: number; n: number } {
  const [state, set] = useState({ now: to, step: 0, n: 0 });
  const at = useRef(to);
  const goal = useRef(to);
  useEffect(() => {
    if (!live || goal.current === to) return;
    const from = at.current;
    const step = to - goal.current;
    goal.current = to;
    const t0 = performance.now();
    const quick = document.documentElement.dataset.motion === "off" || matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    const tick = (t: number) => {
      const k = quick ? 1 : Math.min(1, (t - t0) / 750);
      at.current = Math.round(from + (to - from) * (1 - (1 - k) ** 3));
      set((s) => ({ ...s, now: at.current }));
      if (k < 1) frame = requestAnimationFrame(tick);
    };
    set((s) => ({ now: from, step, n: s.n + 1 }));
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [to, live]);
  return live ? state : { now: to, step: 0, n: 0 };
}
/** An eight-tooth cog with a hole through the middle, centred on 20, 20. */
const COG = (() => {
  const p = (r: number, a: number) => `${(20 + r * Math.cos(a)).toFixed(2)} ${(20 + r * Math.sin(a)).toFixed(2)}`;
  const teeth = Array.from({ length: 8 }, (_, i) => {
    const a = (i * Math.PI) / 4;
    return [p(9, a - 0.27), p(13, a - 0.17), p(13, a + 0.17), p(9, a + 0.27)].join("L");
  });
  return `M${teeth.join("L")}ZM24 20a4 4 0 1 0-8 0a4 4 0 1 0 8 0Z`;
})();

/** The seven colors, and where each one starts for gear score and level. */
export function Bands({ p }: { p: Pick<RiderProfile, "gear" | "level"> }) {
  return (
    <table className="bands">
      <thead>
        <tr>
          <th scope="col">{c.color}</th>
          <th scope="col">{c.level}</th>
          <th scope="col">{c.gear}</th>
        </tr>
      </thead>
      <tbody>
        {BAND_COLORS.map((_, i) => (
          <tr key={i}>
            <th scope="row">
              <Rk at={i}>{c.tiers[i]}</Rk>
            </th>
            <td data-now={levelBand(p.level) === i || undefined}>{LEVEL_BANDS[i]}+</td>
            <td data-now={gearBand(p.gear) === i || undefined}>{num(GEAR_BANDS[i])}+</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Level and how far into it, as a bar. */
export function LevelBar({ p }: { p: Pick<RiderProfile, "level" | "into" | "need"> }) {
  return (
    <div className="lvl" data-band={levelBand(p.level)} style={{ "--lv": BAND_COLORS[levelBand(p.level)] } as CSSProperties}>
      <span className="lvl-track" role="progressbar" aria-label={`${c.level} ${p.level}`} aria-valuemin={0} aria-valuemax={p.need || 1} aria-valuenow={p.need ? p.into : 1}>
        <i style={{ transform: `scaleX(${p.need ? p.into / p.need : 1})` }} />
      </span>
      <small>{p.need ? `${num(p.into)} / ${num(p.need)} ${c.exp}` : c.maxed}</small>
    </div>
  );
}

const clock = (s: number) => `${s >= 60 ? `${Math.floor(s / 60)}:` : ""}${(s % 60).toFixed(2).padStart(s >= 60 ? 5 : 4, "0")}`;
/** One of a rider's bests, written the way it is measured. */
export function statText(k: keyof RideStats, stats: RideStats): string {
  const v = stats[k];
  if (!v) return c.none;
  if (k === "topMph") return `${v.toFixed(1)} mph`;
  if (k === "pegS") return `${v.toFixed(1)} s`;
  if (k === "wheelieFt" || k === "stoppieFt" || k === "scrapeFt") return `${num(v)} ft`;
  if (k === "airS") return `${v.toFixed(1)} s`;
  if (k === "lapS" || k === "circuitS" || k === "serpentS" || k === "needleS" || k === "dragS" || k === "climbS") return clock(v);
  if (k === "miles") return `${v < 10 ? v.toFixed(1) : num(v)} mi`;
  if (k === "climbPct") return `${Math.floor(v)}%`;
  return num(v);
}

/** Profile picture, or the first letter of the name. */
export function Face({ p }: { p: Pick<RiderProfile, "name" | "pic" | "theme"> }) {
  return (
    <span className="pcard-face" data-theme={p.theme} aria-hidden="true">
      {p.pic ? <img src={picSrc(p.pic)} alt="" width="64" height="64" /> : [...p.name][0]?.toUpperCase()}
    </span>
  );
}

/** A rider's card. Members' cards have a moving outline and their own backgrounds. */
export function ProfileCard({ p }: { p: RiderProfile }) {
  const lines: (keyof RideStats)[] = ["topMph", "wheelieFt", "wins", "miles"];
  const rank = usePlace(p.worth);
  return (
    <div className="pcard" data-theme={p.theme} data-member={p.member || undefined}>
      <div className="pcard-in">
        <div className="pcard-banner" aria-hidden="true" />
        <div className="pcard-head">
          <Face p={p} />
          <LevelMark level={p.level} part={p.need ? p.into / p.need : 1} size={66} />
        </div>
        <p className="pcard-name">
          <strong>{p.name}</strong>
          {p.member ? <em>{c.member}</em> : null}
        </p>
        <LevelBar p={p} />
        <dl className="pcard-main">
          <div>
            <dt>{c.gear}</dt>
            <dd>
              <GearScore score={p.gear} />
            </dd>
          </div>
          <div>
            <dt>{c.rank}</dt>
            <dd>
              <Rk at={placeBand(rank.place, rank.of)}>#{rank.place}</Rk>
            </dd>
          </div>
          <div>
            <dt>{c.worth}</dt>
            <dd>
              <WorthBadge worth={p.worth} />
            </dd>
          </div>
        </dl>
        {p.worn.length ? (
          <ul className="pcard-badges">
            {p.worn.map((b) => (
              <li key={b.id}>
                <Badge id={b.id} stats={p.stats} size={44} theirs={!p.you} />
                <span>{c.badges[b.id].name}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="pcard-empty">{c.noBadges}</p>
        )}
        <dl className="pcard-lines">
          {lines.map((k) => (
            <div key={k}>
              <dt>{c.stats[k]}</dt>
              <dd>
                <StatValue stat={k} stats={p.stats} />
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

/**
 * A name on a board, with the badges that rider wears. Pointing at it, tabbing to it or tapping it
 * opens their card. The card is a popover, so no scrolling box or full-screen game can cut it off.
 */
export function RiderName({ p, card = p }: { p: RiderProfile; /** The card to open, when it says more than the row does. */ card?: RiderProfile }) {
  return (
    <span className="rider">
      <CardSpot p={card} className="rider-name">
        <span>{p.name}</span>
        <i className="rider-level" data-band={levelBand(p.level)} style={{ "--tier": BAND_COLORS[levelBand(p.level)] } as CSSProperties}>
          {p.level}
        </i>
      </CardSpot>
      {p.worn.map((b) => (
        <Badge key={b.id} id={b.id} stats={p.stats} size={17} theirs={!p.you} />
      ))}
    </span>
  );
}

/** A button that opens a rider's card when it is pointed at, tabbed to or tapped. */
export function CardSpot({ p, className, label, children }: { p: RiderProfile; className: string; label?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const wait = useRef(0);
  const id = useId();
  const later = useCallback((next: boolean, ms: number) => {
    window.clearTimeout(wait.current);
    wait.current = window.setTimeout(() => setOpen(next), ms);
  }, []);
  useEffect(() => () => window.clearTimeout(wait.current), []);
  useEffect(() => {
    const box = card.current;
    if (!open || !box || !button.current) return;
    box.showPopover?.();
    const at = button.current.getBoundingClientRect();
    const { offsetWidth: w, offsetHeight: h } = box;
    const right = at.right + 12;
    const left = right + w < innerWidth - 8 ? right : Math.max(8, Math.min(at.left, innerWidth - w - 8));
    const beside = left === right;
    const top = beside ? at.top - 40 : at.bottom + 8 + h < innerHeight ? at.bottom + 8 : at.top - h - 8;
    box.style.left = `${left}px`;
    box.style.top = `${Math.max(8, Math.min(top, innerHeight - h - 8))}px`;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.contains(e.target as Node) && !button.current?.contains(e.target as Node)) setOpen(false);
    };
    addEventListener("pointerdown", close);
    addEventListener("keydown", close);
    addEventListener("scroll", close, true);
    return () => {
      removeEventListener("pointerdown", close);
      removeEventListener("keydown", close);
      removeEventListener("scroll", close, true);
    };
  }, [open]);
  /** Focus moving between the name and the card keeps it open. */
  const left = (e: React.FocusEvent) => {
    const to = e.relatedTarget as Node | null;
    if (!card.current?.contains(to) && !button.current?.contains(to)) later(false, 120);
  };
  const mouse = (next: boolean, ms: number) => (e: React.PointerEvent) => {
    if (e.pointerType === "mouse") later(next, ms);
  };
  return (
    <>
      <button
        ref={button}
        type="button"
        className={className}
        aria-label={label}
        data-member={p.member || undefined}
        data-theme={p.theme}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onPointerEnter={mouse(true, 140)}
        onPointerLeave={mouse(false, 160)}
        onClick={() => {
          window.clearTimeout(wait.current);
          setOpen(true);
        }}
        onFocus={(e) => e.target.matches(":focus-visible") && setOpen(true)}
        onBlur={left}
      >
        {children}
      </button>
      {open ? (
        <div ref={card} id={id} popover="manual" className="rider-pop" onBlur={left} onPointerEnter={mouse(true, 0)} onPointerLeave={mouse(false, 160)}>
          <ProfileCard p={p} />
        </div>
      ) : null}
    </>
  );
}

export type Show = "all" | "open" | "locked";
/** How far between the last tier and the next, 0 to 1. Times count down. */
function towardNext(from: number, to: number, now: number, low: boolean): number {
  if (!now) return 0;
  const part = low ? to / now : (now - from) / (to - from);
  return Math.max(0, Math.min(1, part));
}

/** One achievement: its medal, what it is for, how to get the next tier and how close that is. */
export function MedalCard({ tier, mark, name, what, sub, note, children }: { tier: number; mark: ReactNode; name: string; what: string; sub: string; note: string; children?: ReactNode }) {
  return (
    <li data-tier={tier} style={{ "--tier": tierColor(tier) } as CSSProperties}>
      {mark}
      <div>
        <strong>{name}</strong>
        <em>{sub}</em>
        <span>{what}</span>
        {children}
        <small>{note}</small>
      </div>
    </li>
  );
}

/** Buttons for all, unlocked and locked, with how many are in each. */
export function ShowPick({ show, count, onPick, label }: { show: Show; count: Record<Show, number>; onPick: (s: Show) => void; label: string }) {
  return (
    <div className="boards-pick" role="group" aria-label={label}>
      {(["all", "open", "locked"] as const).map((k) => (
        <button key={k} type="button" aria-pressed={k === show} onClick={() => onPick(k)}>
          {c.show[k]} {count[k]}
        </button>
      ))}
    </div>
  );
}

/** Every badge from the game. Seven tiers each, shown as one bar in seven parts. */
export function BadgeWall({ stats }: { stats: RideStats }) {
  const [show, setShow] = useState<Show>("all");
  const all = BADGES.map((b) => ({ b, tier: badgeTier(b, stats), steps: badgeSteps(b) }));
  const open = all.filter((x) => x.tier > 0).length;
  const rows = all.filter((x) => show === "all" || (show === "open") === x.tier > 0);
  return (
    <div className="badge-box">
      <ShowPick show={show} count={{ all: all.length, open, locked: all.length - open }} onPick={setShow} label={copy.ranking.badgesTitle} />
      {rows.length ? null : <p className="muted">{show === "open" ? c.noBadges : c.badgeDone}</p>}
      <ul className="badge-wall">
        {rows.map(({ b, tier, steps }) => {
          const next = steps[tier];
          const from = tier && steps[tier - 1].stat === next?.stat ? steps[tier - 1].v : 0;
          const now = next ? stats[next.stat] : 0;
          return (
            <MedalCard
              key={b.id}
              tier={tier}
              mark={<Badge id={b.id} stats={stats} size={58} />}
              name={c.badges[b.id].name}
              what={c.badges[b.id].what}
              sub={tier ? c.tiers[tier - 1] : c.lockedShort}
              note={next ? `${now ? `${statText(next.stat, stats)}${c.toNext}` : c.firstNext}${statText(next.stat, { ...stats, [next.stat]: next.v })}` : `${statText(steps[tier - 1].stat, stats)}. ${c.badgeDone}`}
            >
              <span className="tier-bar" role="img" aria-label={`${tier}${copy.ranking.of}${BADGE_TIERS}`}>
                {steps.map((_, i) => (
                  <i key={i} style={{ "--tier": tierColor(i + 1), "--p": i < tier ? 1 : i === tier && next ? towardNext(from, next.v, now, LOW_IS_BEST.has(next.stat)) : 0 } as CSSProperties} />
                ))}
              </span>
            </MedalCard>
          );
        })}
      </ul>
    </div>
  );
}
