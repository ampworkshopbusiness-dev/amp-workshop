import { useEffect, useState, type FormEvent } from "react";
import { copy } from "../../data/copy";
import { enterLooksCode } from "../../lib/looks";
import { fetchMembership } from "../../lib/membership";
import { MemberBar } from "./MemberBar";
import { useEntitlement } from "./PremiumGate";

/** What a locked garage shows: how to get a code, and where to type it. */
export function LooksLock() {
  const t = copy.labs.build.panel.looks;
  const { unlocked: member } = useEntitlement();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  /* A member on their own browser finds the code already typed in. */
  useEffect(() => {
    if (!member) return;
    let live = true;
    fetchMembership()
      .then((m) => live && m.looksCode && setCode((was) => was || m.looksCode!))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [member]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setNote("");
    try {
      if (!(await enterLooksCode(code))) setNote(t.codeWrong);
    } catch (err) {
      setNote((err as Error).message || t.codeFailed);
    }
    setBusy(false);
  };
  return (
    <div className="looks-lock">
      <MemberBar title={t.unlockTitle} note={t.unlockNote} cta={t.unlockCta} />
      <form onSubmit={submit}>
        <label>
          {t.codeLabel}
          <input value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={40} />
        </label>
        <button type="submit" className="btn member-btn" disabled={busy || !code.trim()}>
          {busy ? t.codeBusy : t.codeCta}
        </button>
        <p role="status">{note}</p>
      </form>
    </div>
  );
}
