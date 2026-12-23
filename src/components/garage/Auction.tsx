import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { MYTHIC_COLOR } from "../../config/junkyard";
import { copy } from "../../data/copy";
import { mythicControllers, mythicMotors, mythicPacks } from "../../data/mythics";
import { lastResult, LOTS, lotOf, myBids, nextBid, placeBid, saleOf, secondsInto, settleAuction, slotAt, SLOT_MS, type Lot } from "../../lib/auction";
import { BUILD_DEFAULTS } from "../../lib/buildModel";
import { fx } from "../../lib/fx";
import { useWallet } from "../../lib/wallet";
import { Diorama } from "../diorama/Diorama";
import { Rarity } from "../ui/Rarity";
import { SoundToggle } from "./SoundToggle";
import "../../styles/auction.css";

const a = copy.labs.auction;
const n = (v: number) => v.toLocaleString("en-US");
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** What a part is called and the figures behind it. */
export function lotText(lot: Lot): { name: string; specs: [string, string][] } {
  if (lot.kind === "motor") {
    const m = mythicMotors.find((x) => x.id === lot.id)!;
    return { name: `${m.watts / 1000} kW ${a.kinds.motor}`, specs: [[a.specs.power, `${n(m.watts)} W`], ["KV", `${m.kv}`], [a.specs.weight, `${m.addedWeightLb} lb`]] };
  }
  if (lot.kind === "controller") {
    const c = mythicControllers.find((x) => x.id === lot.id)!;
    return { name: `${n(c.phaseAmps)} A ${a.kinds.controller}`, specs: [[a.specs.phase, `${n(c.phaseAmps)} A`], [a.specs.battery, `${c.batteryAmps} A`], [a.specs.rated, `${c.voltMax} V`]] };
  }
  const b = mythicPacks.find((x) => x.id === lot.id)!;
  return { name: `${b.voltsLabel} ${a.kinds.battery}`, specs: [[a.specs.volts, b.voltsLabel], [a.specs.capacity, `${b.ampHours} Ah`], [a.specs.cells, `${b.series}S`]] };
}

const Coins = ({ value }: { value: number }) => (
  <span className="au-coins">
    <i aria-hidden="true" />
    {n(value)}
  </span>
);

/** The time, once a quarter second. Null until the page is live, because the sale is live too. */
function useNow(gap = 250): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => {
      settleAuction();
      setNow(Date.now());
    };
    tick();
    const id = window.setInterval(tick, gap);
    return () => window.clearInterval(id);
  }, [gap]);
  return now;
}

/** The card on the Simulation page: what is on sale this minute. */
export function AuctionDoor() {
  const now = useNow(1000);
  const lot = now === null ? null : lotOf(slotAt(now));
  const sale = now === null ? null : saleOf(slotAt(now), myBids(slotAt(now)), secondsInto(now));
  return (
    <Link to="/labs?lab=auction" className="door neon au-door" style={{ "--hue": MYTHIC_COLOR } as CSSProperties} draggable={false}>
      {lot ? <Diorama kind="auction" item={lot.id} choices={BUILD_DEFAULTS} label={`${a.title}. ${lotText(lot).name}`} /> : null}
      <span className="door-text">
        <strong>{a.title}</strong>
        <span>{a.doorBody}</span>
        {lot && sale ? (
          <span className="au-door-live">
            <b>{lotText(lot).name}</b>
            <Coins value={sale.price || nextBid(lot, 0)} />
            <span>{sale.over ? a.sold : clock(sale.end - secondsInto(now!))}</span>
          </span>
        ) : null}
        <em>{a.doorCta}</em>
      </span>
    </Link>
  );
}

export function Auction() {
  const now = useNow();
  const wallet = useWallet();
  const [asked, setAsked] = useState(0);
  const slot = now === null ? 0 : slotAt(now);
  const lot = lotOf(slot);
  const into = now === null ? 0 : secondsInto(now);
  const sale = useMemo(() => saleOf(slot, now === null ? [] : myBids(slot), into), [slot, into, now, asked]);
  const text = lotText(lot);
  const lead = sale.leader && sale.leader.who === null;
  const left = Math.max(0, sale.end - into);
  const min = nextBid(lot, sale.price);
  const steps = [min, Math.round((min * 1.15) / 50) * 50, Math.round((min * 1.4) / 50) * 50];
  const owned = wallet.unlimited || wallet.skins.includes(lot.part);
  const mine = sale.bids.some((b) => b.who === null);
  const result = now === null ? null : lastResult();
  const beaten = mine && !lead;

  useEffect(() => {
    document.documentElement.classList.add("in-garage");
    return () => document.documentElement.classList.remove("in-garage");
  }, []);
  /* Every new bid ticks, and yours landing or being beaten sounds different. */
  const count = sale.bids.length;
  useEffect(() => {
    if (count) fx(lead ? "brakeOn" : "slide");
  }, [count, lead, slot]);

  const bid = (amount: number) => {
    if (placeBid(amount, Date.now(), wallet.unlimited)) fx("partOn");
    setAsked((x) => x + 1);
  };

  return (
    <div className="gar au" style={{ "--hue": MYTHIC_COLOR } as CSSProperties}>
      <h1 className="sr-only">{a.title}</h1>
      <div className="au-stage">
        {now === null ? null : <Diorama key={lot.id} kind="auction" item={lot.id} choices={BUILD_DEFAULTS} label={`${text.name}. ${copy.labs.doors.look}`} />}
        <div className={`au-clock${left < 30 && !sale.over ? " is-late" : ""}`} role="timer">
          <span>{sale.over ? a.nextIn : a.closes}</span>
          <b>{now === null ? "-:--" : clock(sale.over ? (SLOT_MS / 1000) - into : left)}</b>
        </div>
      </div>
      <header className="gar-top">
        <Link to="/labs" className="gar-exit">
          {a.leave}
        </Link>
        <nav className="gar-tabs" aria-label={a.title}>
          <Link to="/labs?lab=build">{copy.labs.doors.garage.title}</Link>
          <Link to="/labs?lab=packs">{copy.labs.doors.lab.title}</Link>
          <Link to="/labs?lab=auction" aria-current="page">
            {a.tab}
          </Link>
        </nav>
        <span className="au-purse">
          <small>{a.purse}</small>
          <Coins value={wallet.earned} />
        </span>
      </header>
      <SoundToggle />
      <section className="au-panel" aria-label={text.name}>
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
        <div className={`au-price${lead ? " is-you" : ""}`}>
          <span>{sale.over ? a.finalBid : sale.price ? a.topBid : a.opensAt}</span>
          <b>
            <Coins value={sale.price || min} />
          </b>
          <em>{sale.leader ? (lead ? a.you : sale.leader.who) : a.noBids}</em>
        </div>
        {sale.over ? (
          <p className="au-note" role="status">
            {result && result.slot === slot ? (result.won ? a.won : a.lost) : a.closed}
          </p>
        ) : (
          <>
            <div className="au-bids" role="group" aria-label={a.bidLabel}>
              {steps.map((amount, i) => (
                <button key={i} type="button" className={i ? "" : "is-main"} disabled={!!lead || (wallet.unlimited ? false : owned || wallet.earned < amount)} onClick={() => bid(amount)}>
                  {i ? null : <span>{a.bid}</span>}
                  <Coins value={amount} />
                </button>
              ))}
            </div>
            <p className="au-note" role="status">
              {lead ? a.leading : beaten ? a.outbid : owned ? a.owned : wallet.earned < min ? `${a.shortBefore}${n(min - wallet.earned)}${a.shortAfter}` : a.ready}
            </p>
          </>
        )}
        <ol className="au-feed" aria-label={a.feed}>
          {[...sale.bids]
            .reverse()
            .slice(0, 6)
            .map((b) => (
              <li key={b.at} className={b.who === null ? "is-you" : ""}>
                <span>{b.who ?? a.you}</span>
                <Coins value={b.amount} />
              </li>
            ))}
        </ol>
        <details className="au-more">
          <summary>{a.nextTitle}</summary>
          <ol>
            {[1, 2, 3, 4, 5].map((k) => (
              <li key={k}>
                <span>{lotText(lotOf(slot + k)).name}</span>
                <time>{now === null ? "" : new Date((slot + k) * SLOT_MS).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}</time>
              </li>
            ))}
          </ol>
        </details>
        <details className="au-more">
          <summary>{a.howTitle}</summary>
          {a.how.map((t) => (
            <p key={t}>{t}</p>
          ))}
          <p>
            {a.mineBefore}
            {LOTS.filter((l) => wallet.skins.includes(l.part)).length} / {LOTS.length}
          </p>
        </details>
      </section>
    </div>
  );
}
