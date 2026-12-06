import { useCallback, useEffect, useState } from "react";
import { rich } from "../ui/Rich";
import { copy } from "../../data/copy";

/**
 * Entitlement stub.
 *
 * There is no payment provider wired yet, so this deliberately reads a local
 * flag and nothing more. It is NOT access control - client-side gates never are.
 * Before charging anyone, put the paywall at the *data* layer: serve premium
 * `Cause` content from an authenticated endpoint (or an edge function with a
 * Stripe check) so the guide text never reaches an unpaid browser at all.
 */
const KEY = "vw.entitlement";

export function useEntitlement() {
  // `typeof window` rather than the try/catch alone: the pre-render pass runs in
  // Node, where a `localStorage` global exists but has no business being read.
  const [unlocked, setUnlocked] = useState<boolean>(() => {
    try {
      return typeof window !== "undefined" && localStorage.getItem(KEY) === "pro";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const onStorage = () => {
      try {
        setUnlocked(localStorage.getItem(KEY) === "pro");
      } catch {
        /* storage disabled */
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // Placeholder for the real checkout callback.
  const redeem = useCallback((code: string) => {
    if (code.trim().toUpperCase() !== "AMPWORKSHOP-DEV") return false;
    try {
      localStorage.setItem(KEY, "pro");
    } catch {
      /* ignore */
    }
    setUnlocked(true);
    return true;
  }, []);

  const release = useCallback(() => {
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* ignore */
    }
    setUnlocked(false);
  }, []);

  return { unlocked, redeem, release };
}

export function PremiumGate({
  title,
  blurb,
  priceUsd = 12,
}: {
  title: string;
  blurb: string;
  priceUsd?: number;
}) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [bad, setBad] = useState(false);
  const { unlocked, redeem } = useEntitlement();

  if (unlocked) return null;

  return (
    <div
      className="panel"
      style={{
        padding: 18,
        borderColor: "color-mix(in oklab, var(--volt) 30%, var(--line))",
        background:
          "linear-gradient(180deg, color-mix(in oklab, var(--volt) 7%, var(--panel)), var(--panel))",
      }}
    >
      <div style={{ display: "flex", gap: 10, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
        <div style={{ display: "flex", gap: 9, alignItems: "center" }}>
          <span aria-hidden style={{ fontSize: 15 }}>
            ⌁
          </span>
          <strong style={{ fontSize: 14.5 }}>{title}</strong>
        </div>
        <span className="chip" style={{ borderColor: "var(--line)", color: "var(--volt)" }}>
          {copy.gate.passChipBefore} ${priceUsd}
        </span>
      </div>
      <p className="muted" style={{ fontSize: 14.4, lineHeight: 1.7, margin: "9px 0 12px" }}>
        {rich(blurb)}
      </p>
      {!open ? (
        <button className="btn btn-ghost" onClick={() => setOpen(true)} type="button">
          {copy.gate.codeCta}
        </button>
      ) : (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <input
            className="field"
            style={{ maxWidth: 220 }}
            placeholder={copy.gate.codePlaceholder}
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              setBad(false);
            }}
          />
          <button
            className="btn btn-primary"
            type="button"
            onClick={() => {
              if (!redeem(code)) setBad(true);
            }}
          >
            {copy.gate.checkCta}
          </button>
          {bad && (
            <span style={{ color: "var(--danger)", fontSize: 12.5, alignSelf: "center" }}>
              {copy.gate.badCode}
            </span>
          )}
        </div>
      )}
      <p className="muted" style={{ fontSize: 12.5, margin: "12px 0 0", lineHeight: 1.6 }}>
        {copy.gate.offlineNote}
      </p>
    </div>
  );
}
