import { useEffect, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { DAY_CAP, EARN } from "../../config/blueprints";
import { MYTHIC_COLOR } from "../../config/junkyard";
import { copy } from "../../data/copy";
import { mythicControllers, mythicMotors, mythicPacks } from "../../data/mythics";
import { motorKind } from "../../lib/partLabels";
import { aimAt, badgePrints, bossOf, buildPart, LOTS, today, usePrints, type Lot, type Prints } from "../../lib/blueprints";
import { BUILD_DEFAULTS } from "../../lib/buildModel";
import { fx } from "../../lib/fx";
import { useMyProfile } from "../../lib/progress";
import { useRideStats } from "../../lib/rideStats";
import { bossRider, gearOf } from "../../ride/course/rivals";
import { hasBuilt, useWallet, type Wallet } from "../../lib/wallet";
import { FIRST, FLASH, LAST } from "../diorama/buildTimes";
import { Diorama } from "../diorama/Diorama";
import { prefersStill } from "../labs/webgl";
import { PrintIcon } from "../ui/Blueprint";
import { BOSS_MARKS } from "../ui/marks";
import { GearScore } from "../ui/Profile";
import { Rarity } from "../ui/Rarity";
import { SoundToggle } from "./SoundToggle";
import "../../styles/builder.css";

const a = copy.labs.builder;
const n = (v: number) => v.toLocaleString("en-US");
const trackName = { circuit: copy.labs.ride.circuitTitle, drag: copy.labs.ride.dragTitle, course: copy.labs.ride.courseTitle };

/** What a part is called and the figures behind it. */
export function lotText(lot: Lot): { name: string; specs: [string, string][] } {
  if (lot.kind === "motor") {
    const m = mythicMotors.find((x) => x.id === lot.id)!;
    return { name: `${m.watts / 1000} kW ${motorKind(m)}`, specs: [[a.specs.power, `${n(m.watts)} W`], ["KV", `${m.kv}`], [a.specs.weight, `${m.addedWeightLb} lb`]] };
  }
  if (lot.kind === "controller") {
    const c = mythicControllers.find((x) => x.id === lot.id)!;
    return { name: `${n(c.phaseAmps)} A ${a.kinds.controller}`, specs: [[a.specs.phase, `${n(c.phaseAmps)} A`], [a.specs.battery, `${c.batteryAmps} A`], [a.specs.rated, `${c.voltMax} V`]] };
  }
  const b = mythicPacks.find((x) => x.id === lot.id)!;
  return { name: `${b.voltsLabel} ${a.kinds.battery}`, specs: [[a.specs.volts, b.voltsLabel], [a.specs.capacity, `${b.ampHours} Ah`], [a.specs.cells, `${b.series}S`]] };
}

const Coins = ({ value }: { value: number }) => (
  <span className="bp-coins">
    <i aria-hidden="true" />
    {n(value)}
  </span>
);

const PrintCount = ({ value }: { value: string | number }) => (
  <span className="bp-prints">
    <PrintIcon />
    {value}
  </span>
);

/** The part being worked toward, or the first one not owned yet. */
const aimOf = (p: Prints, w: Wallet): Lot => LOTS.find((l) => l.part === p.aim) ?? LOTS.find((l) => !hasBuilt(w, l.part)) ?? LOTS[0];
/** Red badges pay out wherever the blueprints are shown. */
function useBadgePay() {
  const stats = useRideStats();
  useEffect(() => void badgePrints(stats), [stats]);
}
/** What the stage shows. In steps of ten, so the picture is not rebuilt for every blueprint. */
const stageOf = (l: Lot, have: number, owned: boolean) => (owned ? l.id : `${l.id}~${Math.floor((Math.min(1, have / l.prints) * 10)) * 10}`);

/** The card on the Simulation page. */
export function BuilderDoor() {
  const prints = usePrints();
  const wallet = useWallet();
  useBadgePay();
  const lot = aimOf(prints, wallet);
  return (
    <Link to="/labs?lab=builder" className="door neon bp-door" style={{ "--hue": MYTHIC_COLOR } as CSSProperties} draggable={false}>
      {prints.live ? <Diorama kind="builder" item={stageOf(lot, prints.have, hasBuilt(wallet, lot.part))} choices={BUILD_DEFAULTS} label={`${a.title}. ${lotText(lot).name}`} /> : null}
      <span className="door-text">
        <strong>{a.title}</strong>
        <span>{a.doorBody}</span>
        {prints.live ? (
          <span className="bp-door-live">
            <b>{lotText(lot).name}</b>
            <PrintCount value={`${prints.have} / ${lot.prints}`} />
          </span>
        ) : null}
        <em>{a.doorCta}</em>
      </span>
    </Link>
  );
}

export function Builder() {
  const prints = usePrints();
  const wallet = useWallet();
  useBadgePay();
  /** Just put together, so the stage shows it happening. */
  const [fresh, setFresh] = useState("");
  /** The flash has gone off, so it can be called built. */
  const [shown, setShown] = useState(false);
  const lot = aimOf(prints, wallet);
  const owned = hasBuilt(wallet, lot.part);
  const text = lotText(lot);
  const needPrints = Math.max(0, lot.prints - prints.have);
  const purse = wallet.unlimited ? Math.max(wallet.earned, lot.fee) : wallet.earned;
  const needCoins = Math.max(0, lot.fee - purse);
  const ready = prints.live && !needPrints && !needCoins;
  const boss = bossOf();
  const mine = useMyProfile().gear;
  const beaten = prints.boss === today();
  const repeat = prints.day === today() ? prints.today : 0;

  useEffect(() => {
    document.documentElement.classList.add("in-garage");
    return () => document.documentElement.classList.remove("in-garage");
  }, []);
  /* Clunks that come quicker and quicker, then the big one. */
  useEffect(() => {
    if (!fresh) return;
    if (prefersStill()) return setShown(true);
    const ids = Array.from({ length: 11 }, (_, i) => window.setTimeout(() => fx(i % 3 === 2 ? "torque" : "partOn"), (FIRST + (LAST - FIRST) * Math.sqrt(i / 10)) * 1000));
    ids.push(
      window.setTimeout(() => {
        setShown(true);
        fx("thud");
        fx("good");
      }, FLASH * 1000),
    );
    return () => ids.forEach((id) => window.clearTimeout(id));
  }, [fresh]);

  const build = () => {
    if (!buildPart(lot)) return;
    aimAt(lot.part);
    setShown(false);
    setFresh(lot.id);
  };
  const busy = fresh === lot.id && !shown;
  const missing = [needPrints ? `${needPrints}${a.shortPrints}` : "", needCoins ? `${n(needCoins)}${a.shortCoins}` : ""].filter(Boolean).join(a.shortAnd);

  return (
    <div className="gar bp" style={{ "--hue": MYTHIC_COLOR } as CSSProperties}>
      <h1 className="sr-only">{a.title}</h1>
      <div className="bp-stage">
        {prints.live ? <Diorama kind="builder" item={fresh === lot.id && !prefersStill() ? `${lot.id}~build` : stageOf(lot, prints.have, owned)} choices={BUILD_DEFAULTS} label={`${text.name}. ${copy.labs.doors.look}`} /> : null}
        {fresh === lot.id && shown ? (
          <div className="bp-reveal" aria-hidden="true">
            <i />
            <span>{a.yours}</span>
            <b>{text.name}</b>
          </div>
        ) : null}
      </div>
      <header className="gar-top">
        <Link to="/labs" className="gar-exit">
          {a.leave}
        </Link>
        <nav className="gar-tabs" aria-label={a.title}>
          <Link to="/labs?lab=build">{copy.labs.doors.garage.title}</Link>
          <Link to="/labs?lab=packs">{copy.labs.doors.lab.title}</Link>
          <Link to="/labs?lab=builder" aria-current="page">
            {a.tab}
          </Link>
        </nav>
        <span className="bp-have">
          <PrintCount value={prints.have} />
          {wallet.unlimited ? null : <Coins value={wallet.earned} />}
        </span>
      </header>
      <SoundToggle />
      <section className="bp-panel" aria-label={text.name}>
        <header>
          <Rarity tier="mythic" />
          <h2>{text.name}</h2>
          <dl>
            {text.specs.map(([l, v]) => (
              <div key={l}>
                <dt>{l}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </header>
        {owned ? (
          <>
            <p className="bp-note" role="status">
              {busy ? a.building : fresh === lot.id ? a.built : a.owned}
            </p>
            {busy ? null : (
              <Link className="bp-go" to="/labs?lab=build">
                {a.toGarage}
              </Link>
            )}
          </>
        ) : (
          <>
            <div className="bp-bars">
              {([[a.prints, prints.have, lot.prints, "#4fb4ff"], [a.coins, purse, lot.fee, "#ffc93c"]] as const).map(([label, have, need, fill]) => (
                <div key={label} style={{ "--part": `${Math.min(100, (have / need) * 100)}%`, "--fill": fill } as CSSProperties}>
                  <span>{label}</span>
                  <b>
                    {n(Math.min(have, need))} / {n(need)}
                  </b>
                  <u aria-hidden="true" />
                </div>
              ))}
            </div>
            <button type="button" className="bp-go" disabled={!ready} onClick={build}>
              {a.build}
            </button>
            <p className="bp-note" role="status">
              {missing ? `${a.shortBefore}${missing}.` : a.ready}
            </p>
          </>
        )}
        <div className="bp-boss">
          <h3>
            {a.boss.title}: {a.boss.names[boss.who % a.boss.names.length]} <GearScore score={gearOf(bossRider(boss.who), mine, true)} size="sm" mark={BOSS_MARKS[boss.who % BOSS_MARKS.length]} />
          </h3>
          <p className="bp-note">{beaten ? a.boss.beaten : `${a.boss.bodyBefore}${trackName[boss.map]}${a.boss.bodyAfter}`}</p>
          {beaten ? null : <Link to={`/labs?ride=${boss.map}&boss=1`}>{a.boss.cta}</Link>}
        </div>
        <div className="bp-pick" role="group" aria-label={a.pick}>
          {(["motor", "controller", "battery"] as const).map((kind) => [
            <h3 key={kind}>{a.groups[kind]}</h3>,
            ...LOTS.filter((l) => l.kind === kind)
              .sort((x, y) => x.prints - y.prints)
              .map((l) => (
                <button key={l.id} type="button" aria-pressed={l.id === lot.id} onClick={() => aimAt(l.part)}>
                  {lotText(l).name.replace(` ${a.kinds[kind]}`, "")}
                  {hasBuilt(wallet, l.part) ? <small>{a.ownedShort}</small> : <PrintCount value={l.prints} />}
                </button>
              )),
          ])}
        </div>
        <details className="bp-more" open>
          <summary>{a.earnTitle}</summary>
          <ol>
            {(Object.keys(a.earn) as (keyof typeof a.earn)[]).map((k) => (
              <li key={k}>
                <span>{a.earn[k]}</span>
                <PrintCount value={`+${EARN[k]}`} />
              </li>
            ))}
          </ol>
          <p>
            {a.capBefore}
            {repeat} / {DAY_CAP}
          </p>
          <p>{a.note}</p>
        </details>
      </section>
    </div>
  );
}
