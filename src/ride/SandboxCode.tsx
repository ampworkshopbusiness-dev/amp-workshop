import { useState, type FormEvent } from "react";
import { LUCK_CODE } from "../config/junkyard";
import { copy } from "../data/copy";
import { captchaConfigured, solve } from "../lib/captcha";
import { refreshWallet } from "../lib/wallet";

/**
 * Two codes. One opens the loot sliders on this device. The other is
 *  * The owner's way in: the dev password, checked by the server and never by this page, turns on
 * unlimited coins and membership for that sign-in. The attempts are counted and limited there.
 */
export function SandboxCode({ open, lucky, onLucky }: { open: boolean; lucky: boolean; onLucky: () => void }) {
  const t = copy.labs.ride.code;
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (code.replace(/\s/g, "").toUpperCase() === LUCK_CODE) {
      setCode("");
      setNote("");
      return onLucky();
    }
    setBusy(true);
    setNote("");
    try {
      const res = await fetch("/api/session", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ passcode: code, turnstile: (captchaConfigured() && (await solve("dev-signin"))) || undefined }),
      });
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok || !body) throw new Error(body?.error);
      setCode("");
      await refreshWallet();
      window.dispatchEvent(new Event("amp:member"));
    } catch (err) {
      setNote((err as Error).message || t.failed);
    }
    setBusy(false);
  };
  if (open && lucky) return <p className="ride-select-note">{t.done}</p>;
  return (
    <form className="ride-code" onSubmit={submit}>
      <label htmlFor="ride-code">{t.label}</label>
      <input id="ride-code" type="password" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
      <button type="submit" className="ride-btn" disabled={busy || !code.trim()}>
        {busy ? t.busy : t.cta}
      </button>
      <p role="status">{note}</p>
    </form>
  );
}
