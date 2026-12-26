import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Diorama } from "../components/diorama/Diorama";
import { prefersStill } from "../components/labs/webgl";
import { copy } from "../data/copy";
import { bossBeaten, bossOf } from "../lib/blueprints";
import type { BuildChoices } from "../lib/buildModel";
import { STILL, warmStill } from "./LoadingScreen";
import { racerPace } from "../config/progress";
import { gearScore } from "../lib/gear";
import { walletNow } from "../lib/wallet";
import type { RideHow, RideMap } from "./MapPicker";
import { BOSS_PACE, RIDERS, bossRider } from "./course/rivals";

/** How much skill each map takes, 1 to 5. */
const STARS: Record<RideMap, number> = { city: 1, drag: 2, course: 3, circuit: 4, mountain: 5 };
import "../styles/map-banner.css";

const c = copy.labs.ride;
const MAPS: { id: RideMap; title: string; body: string; sky: string; hue: string }[] = [
  { id: "city", title: c.cityTitle, body: c.cityBody, sky: c.cityWeather, hue: "#ff4fd8" },
  { id: "circuit", title: c.circuitTitle, body: c.circuitBody, sky: c.raceWeather, hue: "#ff5a4f" },
  { id: "mountain", title: c.mountain.title, body: c.mountain.body, sky: c.raceWeather, hue: "#59b8ff" },
  { id: "drag", title: c.dragTitle, body: c.dragBody, sky: c.raceWeather, hue: "#ffc46b" },
  { id: "course", title: c.courseTitle, body: c.courseBody, sky: c.raceWeather, hue: "#5fe08f" },
];

/**
 * Every map, one at a time, on one big banner that turns by itself. The bar under the small picture
 * is the clock: when it fills up, the next map comes round. It waits while someone points at it or
 * tabs into it, and stops for good once they pick a map themselves. `live` puts the moving 3D scene
 * on top of the still, and only ever for the map on show. `locked` replaces the ride button.
 */
export function MapBanner({ onRide, live, hold = false, first, locked }: { onRide: (id: RideMap, how?: RideHow) => void; live?: BuildChoices; hold?: boolean; first?: RideMap; locked?: (id: RideMap) => ReactNode }) {
  const [at, setAt] = useState(() => Math.max(0, MAPS.findIndex((m) => m.id === first)));
  const [turning, setTurning] = useState(() => !first && !prefersStill());
  const [inView, setInView] = useState(true);
  const root = useRef<HTMLElement | null>(null);
  const from = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const map = MAPS[at];
  const lock = locked?.(map.id) ?? null;
  /* Worked out in the browser: this page is built ahead of time, and the boss changes at midnight. */
  const [boss, setBoss] = useState<ReturnType<typeof bossOf> | null>(null);
  useEffect(() => {
    if (!hold) setBoss(bossBeaten() ? null : bossOf());
  }, [hold]);

  useEffect(() => {
    if (!root.current) return;
    const watch = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.2 });
    watch.observe(root.current);
    return () => watch.disconnect();
  }, []);

  const go = (to: number) => setAt((to + MAPS.length) % MAPS.length);
  const pick = (to: number) => {
    setTurning(false);
    go(to);
  };
  const ride = (how?: RideHow) => {
    if (!lock) onRide(map.id, how);
  };

  return (
    <section
      ref={root}
      className="mapb"
      aria-roledescription="carousel"
      aria-label={c.banner.label}
      data-wait={hold || !inView}
      style={{ "--hue": map.hue } as CSSProperties}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") pick(at - 1);
        if (e.key === "ArrowRight") pick(at + 1);
      }}
    >
      <div
        className="mapb-stage"
        data-boss={boss?.map === map.id || undefined}
        data-locked={lock ? "true" : undefined}
        onPointerDown={(e) => {
          from.current = { x: e.clientX, y: e.clientY };
          swiped.current = false;
        }}
        onPointerUp={(e) => {
          const a = from.current;
          from.current = null;
          if (!a) return;
          const dx = e.clientX - a.x;
          if (Math.abs(dx) < 44 || Math.abs(dx) < Math.abs(e.clientY - a.y)) return;
          swiped.current = true;
          pick(at + (dx < 0 ? 1 : -1));
        }}
        onPointerCancel={() => (from.current = null)}
        onPointerEnter={() => warmStill(map.id)}
        onClick={(e) => {
          if (!swiped.current && !(e.target as HTMLElement).closest("button, a")) ride();
        }}
      >
        {MAPS.map((m, i) => (
          <img key={m.id} src={STILL[m.id]} alt="" draggable={false} data-on={i === at} loading={i === at ? "eager" : "lazy"} />
        ))}
        {live && !hold ? (
          <div className="mapb-live" key={map.id}>
            <Diorama kind={map.id} choices={live} label={map.title} />
          </div>
        ) : null}
        <div className="mapb-text" key={`${map.id}-text`} aria-live={turning ? "off" : "polite"}>
          <h3>{map.title}</h3>
          <p>{map.body}</p>
          <p className="mapb-stars" role="img" aria-label={`${copy.labs.ride.difficulty}: ${STARS[map.id]}/5`}>
            <span>{copy.labs.ride.difficulty}</span>
            {"★".repeat(STARS[map.id])}
            <i>{"★".repeat(5 - STARS[map.id])}</i>
          </p>
          <p className={map.id === "city" ? "mapb-sky is-wet" : "mapb-sky"}>{map.sky}</p>
          {boss?.map === map.id ? <BossCard day={boss} onGo={lock ? undefined : () => ride("boss")} /> : null}
          {lock ?? (
            <div className="mapb-ways">
              <button type="button" className="mapb-go" onClick={() => ride()}>
                {copy.labs.doors.rideCta}
              </button>
              <button type="button" className="mapb-go mapb-friends" onClick={() => ride("friends")}>
                {copy.labs.doors.friendsCta}
              </button>
            </div>
          )}
        </div>
        <div className="mapb-ctl">
          <button type="button" aria-label={c.banner.prev} onClick={() => pick(at - 1)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
          </button>
          <button type="button" aria-label={turning ? c.banner.stop : c.banner.play} onClick={() => setTurning(!turning)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">{turning ? <path d="M9 6v12M15 6v12" /> : <path d="M8 5l11 7-11 7z" />}</svg>
          </button>
          <button type="button" aria-label={c.banner.next} onClick={() => pick(at + 1)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
          </button>
        </div>
      </div>
      <div className="mapb-tabs">
        {MAPS.map((m, i) => (
          <button key={m.id} type="button" aria-current={i === at} aria-label={`${c.banner.show}${m.title}${boss?.map === m.id ? `. ${copy.labs.builder.boss.title}` : ""}`} data-boss={boss?.map === m.id || undefined} style={{ "--hue": m.hue } as CSSProperties} onClick={() => pick(i)}>
            <img src={STILL[m.id].replace("/ride/", "/ride/small/")} alt="" draggable={false} loading="lazy" />
            <span>{m.title}</span>
            <i>{i === at && turning ? <b onAnimationEnd={() => go(at + 1)} /> : null}</i>
          </button>
        ))}
      </div>
    </section>
  );
}

/** Today's boss on the map it is waiting at. Speed and pull are worked out the way the race does it. */
function BossCard({ day, onGo }: { day: ReturnType<typeof bossOf>; onGo?: () => void }) {
  const w = c.bossCard;
  const b = copy.labs.builder.boss;
  const name = b.names[day.who % b.names.length];
  /* The drag boss is the player's own bike with a bit more, not one of the riders. */
  const bike = day.map === "drag" ? null : RIDERS[bossRider(day.who)];
  const pace = BOSS_PACE * racerPace(gearScore(walletNow()));
  const against = (k: number) => {
    const more = Math.round((k * pace - 1) * 100);
    return more ? `${more > 0 ? "+" : "\u2212"}${Math.abs(more)}%` : w.same;
  };
  const word = (k: number, words: readonly string[]) => words[k >= 1.1 ? 2 : k >= 0.98 ? 1 : 0];
  const rows: [string, number, string][] = bike
    ? [
        [w.top, bike.top, against(bike.top)],
        [w.pull, bike.torque, against(bike.torque)],
        [w.corner, bike.nerve, word(bike.nerve, w.corners)],
        [w.brakes, bike.late, word(bike.late, w.braking)],
      ]
    : [];
  const order = [...rows].sort((x, y) => y[1] - x[1]);
  return (
    <div className="mapb-boss">
      <p className="mapb-boss-name">
        {b.title}: <strong>{name}</strong>
      </p>
      <p>
        {name}
        {bike ? b.here : b.hereDrag}
      </p>
      {bike ? (
        <>
          <dl>
            {rows.map(([label, , value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mapb-boss-more">
            {w.edge}
            {order[0][0].toLowerCase()}. {w.soft}
            {order[3][0].toLowerCase()}. {w.note}
          </p>
        </>
      ) : (
        <p className="mapb-boss-more">{w.dragNote}</p>
      )}
      {onGo ? (
        <button type="button" className="mapb-go" onClick={onGo}>
          {b.cta}
        </button>
      ) : null}
    </div>
  );
}
