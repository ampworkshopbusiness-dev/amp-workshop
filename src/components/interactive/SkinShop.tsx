import { useEffect, useState } from "react";
import { COIN_PACKS, COIN_SKINS, type CoinPackId } from "../../config/coins";
import { copy } from "../../data/copy";
import { skins } from "../../data/cosmetics";
import { rarityOfSkin } from "../../data/rarity";
import { peekProps } from "../garage/PeekBox";
import { Rarity } from "../ui/Rarity";
import { captchaConfigured, solve } from "../../lib/captcha";
import { buyCoins, ownsSkin, refreshWallet, unlockItem, useWallet } from "../../lib/wallet";

const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`;

/** The coin balance, the frame skins it buys, and the packs that top it up. */
export function SkinShop({ value, onPick, trying, onTry }: { value: string; onPick: (id: string) => void; /** The skin being looked at without owning it. */ trying?: string; onTry: (id: string) => void }) {
  const c = copy.labs.build.panel.skins;
  const t = copy.labs.build.panel.preview;
  const wallet = useWallet();
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");

  /* Back from Stripe with a session id: confirm it with the server, then tidy the address. */
  useEffect(() => {
    const url = new URL(window.location.href);
    const session = url.searchParams.get("coins");
    if (!session) return;
    url.searchParams.delete("coins");
    window.history.replaceState(window.history.state, "", url);
    refreshWallet(session)
      .then(() => setNote(c.thanks))
      .catch(() => setNote(c.pending));
  }, [c]);

  const unlock = async (id: string) => {
    const short = COIN_SKINS[id] - wallet.coins;
    if (short > 0 && !wallet.unlimited) return setNote(`${c.shortBefore}${short.toLocaleString("en-US")}${c.shortAfter}`);
    setBusy(id);
    setNote("");
    try {
      await unlockItem(id);
      onPick(id);
    } catch (err) {
      setNote((err as Error).message || c.failed);
    }
    setBusy("");
  };

  const buy = async (id: CoinPackId) => {
    setBusy(id);
    setNote(c.opening);
    try {
      window.location.assign(await buyCoins(id, captchaConfigured() ? await solve("coins") : ""));
    } catch (err) {
      setNote((err as Error).message || c.failed);
      setBusy("");
    }
  };

  const account = wallet.account;
  const balance = wallet.unlimited ? c.unlimited : wallet.coins.toLocaleString("en-US");
  return (
    <>
      <p className="skin-balance">
        <b>{balance}</b> {c.coinsWord}
      </p>
      <p className="lab-setnote">{c.note}</p>
      <ul className="skin-list">
        {skins.map((s) => {
          const mine = ownsSkin(wallet, s.id);
          const on = value === s.id;
          return (
            <li key={s.id || "none"} className="skin-row" {...peekProps("skin", s.id, s.label)}>
              <i className={`skin-swatch is-${s.id || "none"}`} aria-hidden="true" />
              <span>
                <strong>{s.label}</strong>
                <Rarity tier={rarityOfSkin(s.id)} />
                {s.id && mine ? <small>{c.owned}</small> : null}
              </span>
              {mine ? (
                <button type="button" className="look-chip" aria-pressed={on} onClick={() => onPick(s.id)}>
                  {on ? c.wearing : c.wear}
                </button>
              ) : (
                <div className="skin-try">
                  <button type="button" className="look-chip" aria-pressed={trying === s.id} onClick={() => onTry(s.id)}>
                    {trying === s.id ? t.on : t.cta}
                  </button>
                  <button type="button" className="look-chip" disabled={busy !== ""} onClick={() => unlock(s.id)}>
                    {c.unlockBefore}
                    {COIN_SKINS[s.id].toLocaleString("en-US")}
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {wallet.unlimited ? null : (
        <section className="skin-packs">
          <h4>{c.packsTitle}</h4>
          {!account || !account.open ? (
            <p className="lab-setnote">{c.closed}</p>
          ) : !account.signedIn ? (
            <a className="btn" href="/api/auth/google?to=build">
              {c.signIn}
            </a>
          ) : (
            <div className="skin-pack-row">
              {COIN_PACKS.map((k) => (
                <button key={k.id} type="button" className="skin-pack" disabled={busy !== ""} onClick={() => buy(k.id)}>
                  <strong>{k.coins.toLocaleString("en-US")}</strong>
                  <span>{dollars(k.cents)}</span>
                </button>
              ))}
            </div>
          )}
          <p className="lab-setnote">{c.packsNote}</p>
        </section>
      )}
      <p className="lab-setnote" role="status">
        {note}
      </p>
    </>
  );
}
