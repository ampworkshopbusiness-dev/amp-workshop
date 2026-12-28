import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Link, useLocation } from "react-router-dom";
import { Diorama } from "../components/diorama/Diorama";
import { CornerTabs } from "../components/ui/CornerTabs";
import { prefersStill } from "../components/labs/webgl";
import { Rarity } from "../components/ui/Rarity";
import { itemValue } from "../config/coins";
import { colorOfRank, tierOfPrice, type Rank } from "../config/junkyard";
import { batteryPart, controllerPart, holds, isMythic, motorPart, partPrice } from "../config/parts";
import { motorUnlockName } from "../lib/partLabels";
import { pageMeta } from "../config/pages";
import { BUILD_DEFAULTS, allControllers, allMotors } from "../lib/buildModel";
import { chassisItem, chassisList } from "../data/chassis";
import { copy } from "../data/copy";
import { skins } from "../data/cosmetics";
import { rarityOfPart } from "../data/rarity";
import { mythicControllers, mythicMotors, mythicPacks } from "../data/mythics";
import { packOf } from "../data/packs";
import { fx } from "../lib/fx";
import { useSavedBuild } from "../lib/savedBuild";
import { useSeo } from "../lib/useSeo";
import { sellItems, sellPrice, useWallet } from "../lib/wallet";
import "../styles/inventory.css";

const c = copy.inventory;
const n = (v: number) => v.toLocaleString("en-US");
type Kind = "motor" | "controller" | "battery" | "frame" | "skin";
const KINDS: Kind[] = ["motor", "controller", "battery", "frame", "skin"];
/** Shown until the 3D model is in, or where there is no 3D. */
const ICON: Record<Kind, string> = {
  motor: "M12 4a8 8 0 1 0 .1 0M12 9a3 3 0 1 0 .1 0M12 1.5V4M12 20v2.5M1.5 12H4M20 12h2.5",
  controller: "M4 7h16v10H4zM8 7V3.5M12 7V3.5M16 7V3.5M8 20.5V17M16 20.5V17M8 12h8",
  battery: "M3 8h16v9H3zM19 11h2.5v3H19M7 11v3M11 11v3M15 11v3",
  frame: "M4 15L9 6h6l5 9M9 6l3 9h8M4 15h8M4 12.5a2.5 2.5 0 1 0 .1 0M20 12.5a2.5 2.5 0 1 0 .1 0",
  skin: "M5 4h10v6H5zM15 6h4v6h-7v3M10.5 15h3v6h-3z",
};
/** The builder's own name for a mythic part. */
const mythicOf = (id: string) =>
  (mythicMotors.find((m) => motorPart(m) === id) ?? mythicControllers.find((k) => controllerPart(k) === id) ?? mythicPacks.find((b) => batteryPart(b.series) === id))?.id;
interface Item {
  id: string;
  kind: Kind;
  name: string;
  tier: Rank;
  worth: number;
  sells: number;
  fitted: boolean;
}

/** Rows are filled up with empty sockets. Twelve fits both three and four across. */
const SOCKETS = 12;

/** A score that rolls to its new value, like a machine counting coins. */
function Score({ value }: { value: number }) {
  const [now, setNow] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    if (start === value || prefersStill()) {
      from.current = value;
      setNow(value);
      return;
    }
    const t0 = performance.now();
    let id = 0;
    const roll = () => {
      const k = Math.min(1, (performance.now() - t0) / 700);
      from.current = Math.round(start + (value - start) * (1 - (1 - k) ** 3));
      setNow(from.current);
      if (k < 1) id = requestAnimationFrame(roll);
    };
    id = requestAnimationFrame(roll);
    return () => cancelAnimationFrame(id);
  }, [value]);
  return <>{n(now)}</>;
}

/** Everything the rider owns, and the quickest way to turn it back into coins. */
export function Inventory() {
  useSeo(pageMeta("/inventory"));
  const wallet = useWallet();
  const saved = useSavedBuild();
  const [kind, setKind] = useState<Kind | "all">("all");
  const [selling, setSelling] = useState(false);
  const garage = (useLocation().state as { garage?: string } | null)?.garage ?? "build";
  const [picked, setPicked] = useState<string[]>([]);
  const [paid, setPaid] = useState(0);
  /** Being sold: these fly off before they are gone. */
  const [going, setGoing] = useState<string[]>([]);
  /** The one on the big stage. */
  const [star, setStar] = useState("");
  const stage = useRef<HTMLElement>(null);
  const b = saved.choices;
  const motor = allMotors.find((m) => m.id === b.motorId);
  const ctrl = allControllers.find((k) => k.id === b.controllerId);
  const fitted = [motor && motorPart(motor), ctrl && controllerPart(ctrl), batteryPart(b.series), chassisItem(b.chassisId ?? "mid"), b.skinId];

  const items = wallet.skins
    .map((id): Item => {
      const [, letter, size] = /^([mcb])-(\d+)/.exec(id) ?? [];
      const frame = chassisList.find((f) => chassisItem(f.id) === id);
      const kind: Kind = letter === "m" ? "motor" : letter === "c" ? "controller" : letter === "b" ? "battery" : frame ? "frame" : "skin";
      const name =
        kind === "motor" ? motorUnlockName(Number(size), allMotors.filter((m) => m.watts === Number(size) && (motorPart(m) === id || holds([id], motorPart(m)))).map((m) => m.kind)) : kind === "controller" ? `${size}${c.controller}` : kind === "battery" ? `${packOf(Number(size)).size.volts}${c.battery}` : kind === "frame" ? `${frame!.label}${c.frame}` : `${skins.find((s) => s.id === id)?.label ?? id}${c.skin}`;
      return { id, kind, name, tier: partPrice(id) ? rarityOfPart(id) : tierOfPrice(itemValue(id)), worth: itemValue(id), sells: sellPrice(id), fitted: fitted.some((f) => !!f && holds([id], f)) };
    })
    .filter((i) => i.worth > 0)
    .sort((x, y) => y.worth - x.worth || x.name.localeCompare(y.name));
  const shown = items.filter((i) => kind === "all" || i.kind === kind);
  const total = items.filter((i) => picked.includes(i.id)).reduce((sum, i) => sum + i.sells, 0);
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((q) => q !== id) : [...p, id]));
  const stop = () => {
    setSelling(false);
    setPicked([]);
  };
  const top = shown.find((i) => i.id === star) ?? shown[0];
  const look = (id: string) => {
    setStar(id);
    /* On a phone the stage is above the slots, so bring it back into view. */
    if (window.innerWidth <= 860) stage.current?.scrollIntoView({ block: "nearest", behavior: prefersStill() ? "auto" : "smooth" });
  };
  const picture = (i: Item) => <Diorama key={i.id} kind={isMythic(i.id) ? "builder" : "item"} item={mythicOf(i.id) ?? i.id} choices={BUILD_DEFAULTS} label={i.name} />;
  const icon = (i: Item) => (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={ICON[i.kind]} />
    </svg>
  );
  const sell = (out: string[]) => {
    setGoing(out);
    stop();
    fx("good");
    window.setTimeout(
      () => {
        setPaid(sellItems(out));
        setGoing([]);
      },
      prefersStill() ? 0 : 420,
    );
  };

  return (
    <div className="page-narrow inv">
      <CornerTabs />
      <header className="inv-head">
        <div>
          {/* Back to the garage tab this was opened from. */}
          <Link to={`/labs?lab=${garage}`} className="inv-back">
            {c.garage}
          </Link>
          <h1 className="t-page">{c.title}</h1>
          <p>{c.lead}</p>
        </div>
        <dl className="inv-sum">
          <div>
            <dt>{c.coins}</dt>
            <dd>{wallet.unlimited ? "∞" : <Score value={wallet.coins} />}</dd>
          </div>
          <div>
            <dt>{c.worth}</dt>
            <dd>
              <Score value={items.reduce((sum, i) => sum + i.worth, 0)} />
            </dd>
          </div>
          <div>
            <dt>{c.count}</dt>
            <dd>{items.length}</dd>
          </div>
        </dl>
      </header>
      {items.length ? (
        <>
          <div className="inv-cab">
            {top ? (
              <section ref={stage} className="inv-stage" aria-label={c.stage} data-tier={top.tier} data-going={going.includes(top.id) || undefined} style={{ "--tier": colorOfRank(top.tier) } as CSSProperties}>
                <div className="inv-show" key={top.id}>
                  {icon(top)}
                  {picture(top)}
                </div>
                <div className="inv-plate">
                  <h2>{top.name}</h2>
                  <Rarity tier={top.tier} />
                  {top.fitted ? <em>{c.inUse}</em> : null}
                  <dl>
                    <div>
                      <dt>{c.worthRow}</dt>
                      <dd>{n(top.worth)}</dd>
                    </div>
                    <div>
                      <dt>{c.sellRow}</dt>
                      <dd>{top.sells ? n(top.sells) : "0"}</dd>
                    </div>
                  </dl>
                  {top.sells ? (
                    <button type="button" className="inv-cash" disabled={going.length > 0} onClick={() => sell([top.id])}>
                      {c.sellOne}
                      {n(top.sells)}
                    </button>
                  ) : (
                    <p className="inv-fixed">
                      {c.noSale}. {c.noSaleWhy}.
                    </p>
                  )}
                </div>
              </section>
            ) : null}
            <section className="inv-rack" aria-label={c.slots}>
              <div className="inv-bar">
                <div className="inv-kinds" role="group" aria-label={c.slots}>
                  {(["all", ...KINDS] as const).map((k) =>
                    k === "all" || items.some((i) => i.kind === k) ? (
                      <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>
                        {c.kinds[k]}
                      </button>
                    ) : null,
                  )}
                </div>
              </div>
              <div className="inv-line">
                <p className="inv-say" role="status">
                  {paid ? `${c.sold}${n(paid)} ${c.coins.toLowerCase()}.` : selling ? c.quickHint : ""}
                </p>
                {selling ? null : (
                  <button type="button" className="inv-quick" onClick={() => (setSelling(true), setPaid(0))}>
                    {c.quick}
                  </button>
                )}
              </div>
              <ul className="inv-grid" data-selling={selling || undefined}>
                {shown.map((i, at) => (
                  <li key={i.id} className="inv-item" data-tier={i.tier} data-star={(!selling && i === top) || undefined} data-going={going.includes(i.id) || undefined} style={{ "--tier": colorOfRank(i.tier), "--at": Math.min(at, 14) } as CSSProperties}>
                    <button
                      type="button"
                      aria-pressed={selling ? picked.includes(i.id) : i === top}
                      disabled={selling && !i.sells}
                      onClick={() => {
                        if (selling) toggle(i.id);
                        else look(i.id);
                      }}
                    >
                      <span className="inv-pic">
                        {icon(i)}
                        {picture(i)}
                      </span>
                      <b>{i.name}</b>
                      <span className="inv-worth">{selling ? (i.sells ? n(i.sells) : c.noSale) : copy.labs.ride.junk.tiers[i.tier]}</span>
                    </button>
                  </li>
                ))}
                {Array.from({ length: (SOCKETS - (shown.length % SOCKETS)) % SOCKETS }, (_, i) => (
                  <li key={`empty-${i}`} className="inv-socket" aria-hidden="true" />
                ))}
              </ul>
              {selling ? (
                <div className="inv-till">
                  <button type="button" className="btn btn-ghost" onClick={() => setPicked(items.filter((i) => i.sells && !i.fitted && (i.tier === "common" || i.tier === "uncommon")).map((i) => i.id))}>
                    {c.pickLow}
                  </button>
                  <button type="button" className="btn btn-ghost" onClick={stop}>
                    {c.cancel}
                  </button>
                  <button type="button" className="btn btn-primary" disabled={!picked.length} onClick={() => sell(picked)}>
                    {picked.length ? `${c.sell} ${picked.length}${picked.length === 1 ? c.items.one : c.items.many}${c.forCoins}${n(total)}` : c.sell}
                  </button>
                </div>
              ) : null}
            </section>
          </div>
          <p className="inv-note">{c.note}</p>
        </>
      ) : (
        <div className="inv-empty">
          <p>{c.empty}</p>
          <Link className="btn btn-primary" to="/labs">
            {c.ride}
          </Link>
        </div>
      )}
      <p className="inv-kept">
        {wallet.account?.signedIn ? c.synced : c.local}{" "}
        {wallet.account && !wallet.account.signedIn && wallet.account.google ? <a href="/api/auth/google?to=inventory">{c.signIn}</a> : null}
      </p>
    </div>
  );
}
