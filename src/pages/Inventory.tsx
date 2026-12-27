import { useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { Diorama } from "../components/diorama/Diorama";
import { CornerTabs } from "../components/ui/CornerTabs";
import { prefersStill } from "../components/labs/webgl";
import { Rarity } from "../components/ui/Rarity";
import { itemValue } from "../config/coins";
import { colorOfRank, tierOfPrice, type Rank } from "../config/junkyard";
import { batteryPart, controllerPart, isMythic, motorPart, partPrice } from "../config/parts";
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

/** Everything the rider owns, and the quickest way to turn it back into coins. */
export function Inventory() {
  useSeo(pageMeta("/inventory"));
  const wallet = useWallet();
  const saved = useSavedBuild();
  const [kind, setKind] = useState<Kind | "all">("all");
  const [selling, setSelling] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [paid, setPaid] = useState(0);
  /** Being sold: these fly off before they are gone. */
  const [going, setGoing] = useState<string[]>([]);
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
        kind === "motor" ? `${n(Number(size))} W ${c.kinds.motor.toLowerCase().replace(/s$/, "")}` : kind === "controller" ? `${size}${c.controller}` : kind === "battery" ? `${packOf(Number(size)).size.volts}${c.battery}` : kind === "frame" ? `${frame!.label}${c.frame}` : `${skins.find((s) => s.id === id)?.label ?? id}${c.skin}`;
      return { id, kind, name, tier: partPrice(id) ? rarityOfPart(id) : tierOfPrice(itemValue(id)), worth: itemValue(id), sells: sellPrice(id), fitted: fitted.includes(id) };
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
  const sell = () => {
    const out = picked;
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
      <header className="pg-head">
        <h1 className="t-page">{c.title}</h1>
        <p className="t-lead">{c.lead}</p>
      </header>
      <dl className="inv-sum">
        <div>
          <dt>{c.coins}</dt>
          <dd>{wallet.unlimited ? "∞" : n(wallet.coins)}</dd>
        </div>
        <div>
          <dt>{c.worth}</dt>
          <dd>{n(items.reduce((sum, i) => sum + i.worth, 0))}</dd>
        </div>
        <div>
          <dt>{c.count}</dt>
          <dd>{items.length}</dd>
        </div>
      </dl>
      <p className="inv-kept">
        {wallet.account?.signedIn ? c.synced : c.local}{" "}
        {wallet.account && !wallet.account.signedIn && wallet.account.google ? <a href="/api/auth/google?to=inventory">{c.signIn}</a> : null}
      </p>
      {items.length ? (
        <>
          <div className="inv-bar">
            <div className="inv-kinds" role="group" aria-label={c.title}>
              {(["all", ...KINDS] as const).map((k) =>
                k === "all" || items.some((i) => i.kind === k) ? (
                  <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>
                    {c.kinds[k]}
                  </button>
                ) : null,
              )}
            </div>
            {selling ? null : (
              <button type="button" className="btn btn-primary" onClick={() => (setSelling(true), setPaid(0))}>
                {c.quick}
              </button>
            )}
          </div>
          <p className="inv-say" role="status">
            {paid ? `${c.sold}${n(paid)} ${c.coins.toLowerCase()}.` : selling ? c.quickHint : ""}
          </p>
          <ul className="inv-grid">
            {shown.map((i, at) => {
              const body = (
                <>
                  <span className="inv-pic">
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d={ICON[i.kind]} />
                    </svg>
                    <Diorama kind={isMythic(i.id) ? "builder" : "item"} item={mythicOf(i.id) ?? i.id} choices={BUILD_DEFAULTS} label={i.name} />
                  </span>
                  <b>{i.name}</b>
                  <Rarity tier={i.tier} />
                  <span className="inv-worth">
                    {c.worthEach}
                    {n(i.worth)}
                  </span>
                  {selling ? <span className="inv-sells">{i.sells ? `${c.sellsFor}${n(i.sells)}` : c.noSale}</span> : null}
                  {i.fitted ? <em>{c.inUse}</em> : null}
                </>
              );
              return (
                <li key={i.id} className="inv-item" data-tier={i.tier} data-going={going.includes(i.id) || undefined} style={{ "--tier": colorOfRank(i.tier), "--at": Math.min(at, 14) } as CSSProperties}>
                  <button
                    type="button"
                    aria-pressed={selling ? picked.includes(i.id) : undefined}
                    disabled={selling && !i.sells}
                    title={i.sells ? undefined : c.noSaleWhy}
                    onClick={() => {
                      if (!i.sells) return;
                      setSelling(true);
                      setPaid(0);
                      toggle(i.id);
                    }}
                  >
                    {body}
                  </button>
                </li>
              );
            })}
          </ul>
          {selling ? (
            <div className="inv-till">
              <button type="button" className="btn btn-ghost" onClick={() => setPicked(items.filter((i) => i.sells && !i.fitted && (i.tier === "common" || i.tier === "uncommon")).map((i) => i.id))}>
                {c.pickLow}
              </button>
              <button type="button" className="btn btn-ghost" onClick={stop}>
                {c.cancel}
              </button>
              <button type="button" className="btn btn-primary" disabled={!picked.length} onClick={sell}>
                {picked.length ? `${c.sell} ${picked.length}${picked.length === 1 ? c.items.one : c.items.many}${c.forCoins}${n(total)}` : c.sell}
              </button>
            </div>
          ) : null}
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
    </div>
  );
}
