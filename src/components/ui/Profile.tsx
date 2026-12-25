import { useCallback, useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { BADGES, BADGE_TIERS, TIER_OF, badgeTier } from "../../config/progress";
import { TIERS } from "../../config/junkyard";
import type { RideStats } from "../../config/rating";
import { copy } from "../../data/copy";
import type { RiderProfile } from "../../lib/riders";
import { placeOf, WorthBadge } from "./Rating";
import "../../styles/profile.css";

const c = copy.ranking.profile;
const num = (n: number) => Math.round(n).toLocaleString("en-US");
/** The color of a badge tier, 1 to 5. */
export const tierColor = (tier: number): string => TIERS.find((t) => t.id === TIER_OF[tier - 1])?.color ?? "#5b6675";

/** One small line drawing per badge, on a 24 by 24 grid. */
const GLYPH: Record<string, string> = {
  wheelie: "M6 17a3 3 0 1 0 .1 0M16 7a3 3 0 1 0 .1 0M8 18l7-9M4 21h16",
  stoppie: "M18 15a3 3 0 1 0 .1 0M8 5a3 3 0 1 0 .1 0M16 16L9 9M4 21h16",
  sparks: "M4 18h9M14 18l5-5M15 18l5-2M13 16l3-7M6 14a4 4 0 0 1 7 0",
  air: "M3 19c4-9 9-12 18-13M16 4l5 2-3 5M4 21h5",
  speed: "M4 17a8 8 0 1 1 16 0M12 17l4-6M7 17h.1M17 17h.1",
  dirt: "M2 18c3-6 6-6 8 0s5 6 8-2l4-3M6 8h.1M11 6h.1M16 9h.1",
  circuit: "M7 5h8a4 4 0 0 1 0 8h-4a3 3 0 0 0 0 6h7M5 3v18",
  strip: "M9 3L6 21M15 3l3 18M12 5v3M12 11v3M12 17v3",
  climb: "M3 20l6-11 4 6 3-5 5 10zM9 9V4l4 1.500L9 7",
  wins: "M7 4h10v5a5 5 0 0 1-10 0zM7 6H4c0 3 1 4 3 4M17 6h3c0 3-1 4-3 4M12 14v4M8 20h8",
  miles: "M12 21s6-6.5 6-11a6 6 0 0 0-12 0c0 4.5 6 11 6 11M12 8.500a1.8 1.8 0 1 0 .1 0",
  daily: "M5 6h14v14H5zM5 10h14M9 3v4M15 3v4M9 15l2 2 4-4",
  courier: "M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8",
  scrap: "M14 5a4 4 0 0 0-5 5l-5 5 3 4 6-6a4 4 0 0 0 6-5l-3 2-3-2z",
  gear: "M12 8.500a3.5 3.5 0 1 0 .1 0M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.600l2 2M16.4 16.400l2 2M5.6 18.400l2-2M16.4 7.600l2-2",
};

/** A badge: a shield in its tier's color, with one mark lit for each tier reached. */
export function BadgeMark({ id, tier, size = 40 }: { id: string; tier: number; size?: number }) {
  const label = tier ? `${c.badges[id].name}, ${c.tiers[tier - 1]}` : `${c.badges[id].name}, ${c.locked}`;
  return (
    <svg className="badge" viewBox="0 0 48 54" width={size} height={size * 1.125} role="img" aria-label={label} data-tier={tier} style={{ "--tier": tierColor(tier) } as CSSProperties}>
      <title>{label}</title>
      <path className="badge-plate" d="M24 2l19 8v18c0 12-9 19-19 24C14 47 5 40 5 28V10z" />
      <path className="badge-shine" d="M24 2l19 8v7L5 31V10z" />
      <path className="badge-glyph" d={GLYPH[id]} transform="translate(9.6 8) scale(1.2)" />
      {Array.from({ length: BADGE_TIERS }, (_, i) => (
        <circle key={i} className="badge-pip" data-on={i < tier || undefined} cx={14 + i * 5} cy={40.5} r="1.6" />
      ))}
    </svg>
  );
}

/** Level and how far into it, as a bar. */
export function LevelBar({ p }: { p: Pick<RiderProfile, "level" | "into" | "need"> }) {
  return (
    <div className="lvl">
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
  if (k === "wheelieFt" || k === "stoppieFt" || k === "scrapeFt") return `${num(v)} ft`;
  if (k === "airS") return `${v.toFixed(1)} s`;
  if (k === "lapS" || k === "circuitS" || k === "dragS" || k === "climbS") return clock(v);
  if (k === "miles") return `${v < 10 ? v.toFixed(1) : num(v)} mi`;
  if (k === "climbPct") return `${Math.floor(v)}%`;
  return num(v);
}

/** A rider's card. Members' cards have a moving outline and their own backgrounds. */
export function ProfileCard({ p }: { p: RiderProfile }) {
  const lines: (keyof RideStats)[] = ["topMph", "wheelieFt", "wins", "miles"];
  return (
    <div className="pcard" data-theme={p.theme} data-member={p.member || undefined}>
      <div className="pcard-in">
        <div className="pcard-banner" aria-hidden="true" />
        <div className="pcard-head">
          <span className="pcard-face" aria-hidden="true">
            {[...p.name][0]?.toUpperCase()}
          </span>
          <span className="pcard-level">
            <small>{c.level}</small>
            <b>{p.level}</b>
          </span>
        </div>
        <p className="pcard-name">
          <strong>{p.name}</strong>
          {p.member ? <em>{c.member}</em> : null}
        </p>
        <LevelBar p={p} />
        <dl className="pcard-main">
          <div>
            <dt>{c.gear}</dt>
            <dd>{num(p.gear)}</dd>
          </div>
          <div>
            <dt>{c.rank}</dt>
            <dd>#{placeOf(p.worth).place}</dd>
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
                <BadgeMark id={b.id} tier={b.tier} size={44} />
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
              <dd>{statText(k, p.stats)}</dd>
            </div>
          ))}
        </dl>
        {p.you ? null : <p className="pcard-note">{c.madeUp}</p>}
      </div>
    </div>
  );
}

/**
 * A name on a board, with the badges that rider wears. Pointing at it, tabbing to it or tapping it
 * opens their card. The card is a popover, so no scrolling box or full-screen game can cut it off.
 */
export function RiderName({ p }: { p: RiderProfile }) {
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
  const mouse = (next: boolean, ms: number) => (e: React.PointerEvent) => {
    if (e.pointerType === "mouse") later(next, ms);
  };
  return (
    <span className="rider">
      <button
        ref={button}
        type="button"
        className="rider-name"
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
        onBlur={() => later(false, 120)}
      >
        <span>{p.name}</span>
        <i className="rider-level">{p.level}</i>
        {p.worn.map((b) => (
          <BadgeMark key={b.id} id={b.id} tier={b.tier} size={17} />
        ))}
      </button>
      {open ? (
        <div ref={card} id={id} popover="manual" className="rider-pop" onPointerEnter={mouse(true, 0)} onPointerLeave={mouse(false, 160)}>
          <ProfileCard p={p} />
        </div>
      ) : null}
    </span>
  );
}

/** Every badge, the tier reached, and what the next one takes. */
export function BadgeWall({ stats }: { stats: RideStats }) {
  return (
    <ul className="badge-wall">
      {BADGES.map((b) => {
        const tier = badgeTier(b, stats);
        const next = b.steps[tier];
        return (
          <li key={b.id} data-tier={tier} style={{ "--tier": tierColor(tier) } as CSSProperties}>
            <BadgeMark id={b.id} tier={tier} size={52} />
            <div>
              <strong>{c.badges[b.id].name}</strong>
              <em>{tier ? c.tiers[tier - 1] : c.locked}</em>
              <span>{next ? `${c.badges[b.id].how} ${statText(b.stat, { ...stats, [b.stat]: next })}` : c.badgeDone}</span>
              <small>
                {c.bestSoFar} {statText(b.stat, stats)}
              </small>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
