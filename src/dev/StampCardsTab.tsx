import { useCallback, useEffect, useState, type FormEvent } from "react";
import { copy } from "../data/copy";
import { StampCardFace } from "../components/money/StampCard";
import {
  StampRequestError,
  fetchOwnerStampCard,
  stampAction,
  stampDate,
  stampEventLabel,
  stampRewardLabel,
  type StampAccount,
  type StampCardData,
  type StampMilestone,
  type StampReward,
} from "../lib/stamps";

type Notice = { tone: "ok" | "bad"; text: string } | null;
type AvailableReward = StampReward & { card: StampCardData; cardIndex: number; key: string };

function mutationId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function StampCardsTab() {
  const [code, setCode] = useState("");
  const [account, setAccount] = useState<StampAccount | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  const load = useCallback(async (wanted: string) => {
    if (!wanted) return;
    setLoading(true);
    setNotice(null);
    try {
      setAccount(await fetchOwnerStampCard(wanted));
    } catch (err) {
      setAccount(null);
      setNotice({ tone: "bad", text: err instanceof Error ? err.message : copy.stamps.owner.loadError });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!code) return;
    const normalized = code.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
    if (normalized.length === 6) void load(normalized);
  }, [code, load]);

  function submit(event: FormEvent) {
    event.preventDefault();
    void load(code);
  }

  async function act(action: "stamp" | "reward", cardIndex?: number, milestone?: StampMilestone) {
    if (!account) return;
    const reward = milestone ? stampRewardLabel(account.cards[cardIndex ?? account.currentCard]?.tier ?? account.tier, milestone) : "";
    if (action === "reward" && !window.confirm(copy.stamps.owner.confirmReward.replace("{reward}", reward).replace("{code}", account.code))) return;
    setBusy(true);
    setNotice(null);
    try {
      const next = await stampAction(account.code, {
        action,
        expectedRev: account.rev,
        mutationId: mutationId(),
        ...(cardIndex !== undefined ? { card: cardIndex } : {}),
        ...(milestone !== undefined ? { milestone } : {}),
      });
      setAccount(next);
      setNotice({ tone: "ok", text: action === "stamp" ? copy.stamps.owner.stampDone : copy.stamps.owner.rewardDone });
    } catch (err) {
      if (err instanceof StampRequestError && err.account) setAccount(err.account);
      setNotice({ tone: "bad", text: err instanceof Error ? err.message : copy.stamps.owner.loadError });
    } finally {
      setBusy(false);
    }
  }

  const current = account?.cards[account.currentCard] ?? account?.cards[account.cards.length - 1];
  const canStamp = Boolean(current && current.status === "active" && current.stamps < current.maxStamps);
  const rewards: AvailableReward[] = account
    ? account.cards.flatMap((card, cardIndex) =>
        card.rewards
          .filter((reward) => reward.status === "available")
          .map((reward) => ({ ...reward, card, cardIndex, key: `${card.startedAt}-${reward.milestone}` })),
      )
    : [];
  const history = account
    ? account.cards
        .flatMap((card) => card.events.map((event) => ({ ...event, card, key: `${card.startedAt}-${event.at}-${event.type}-${event.milestone ?? 0}` })))
        .sort((a, b) => b.at - a.at)
        .slice(0, 12)
    : [];

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <form className="panel" style={{ padding: 16, display: "grid", gap: 10 }} onSubmit={submit}>
        <h2 style={{ fontSize: "calc(16px * var(--text-scale))", fontWeight: 740, margin: 0 }}>{copy.stamps.owner.title}</h2>
        <p className="muted" style={{ fontSize: "calc(13.4px * var(--text-scale))", lineHeight: 1.65, margin: 0 }}>{copy.stamps.owner.lead}</p>
        <label style={{ display: "grid", gap: 6 }}>
          <span style={{ fontSize: "calc(13px * var(--text-scale))", fontWeight: 650 }}>{copy.stamps.owner.codeLabel}</span>
          <input
            className="field"
            value={code}
            onChange={(event) => setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6))}
            placeholder={copy.stamps.owner.codePlaceholder}
            autoComplete="off"
            inputMode="text"
            maxLength={6}
            style={{ fontFamily: "var(--font-mono)", letterSpacing: "0.12em" }}
          />
        </label>
        <button type="submit" className="btn btn-primary" disabled={loading || code.length !== 6} style={{ justifySelf: "start" }}>
          {loading ? copy.stamps.owner.loading : copy.stamps.owner.loadCta}
        </button>
        {notice && <p style={{ color: notice.tone === "ok" ? "var(--volt)" : "var(--danger)", fontSize: "calc(13px * var(--text-scale))", margin: 0 }} role="status">{notice.text}</p>}
      </form>

      {!account && !loading && (
        <div className="panel" style={{ padding: 16 }}>
          <h3 style={{ fontSize: "calc(14.5px * var(--text-scale))", margin: "0 0 6px" }}>{copy.stamps.owner.noCardTitle}</h3>
          <p className="muted" style={{ fontSize: "calc(13.2px * var(--text-scale))", lineHeight: 1.6, margin: 0 }}>{copy.stamps.owner.noCardBody}</p>
        </div>
      )}

      {account && current && (
        <>
          <div className="panel" style={{ padding: 14, display: "grid", gap: 10 }}>
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              <strong style={{ fontSize: "calc(14px * var(--text-scale))" }}>{account.code}</strong>
              <span className="muted" style={{ fontSize: "calc(13px * var(--text-scale))" }}>{account.email || copy.stamps.owner.noEmail}</span>
              <span className="chip">{copy.stamps.owner.revLabel} {account.rev}</span>
              <button type="button" className="btn btn-ghost" style={{ marginLeft: "auto", padding: "6px 10px", fontSize: "calc(13px * var(--text-scale))" }} onClick={() => void load(account.code)} disabled={loading}>
                {copy.stamps.owner.reloadCta}
              </button>
            </div>
            <button type="button" className="btn btn-primary" onClick={() => void act("stamp")} disabled={busy || !canStamp} style={{ justifySelf: "start" }}>
              {busy ? copy.stamps.owner.adding : copy.stamps.owner.addStampCta}
            </button>
            {!canStamp && <p className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", margin: 0 }}>{current.stamps >= current.maxStamps ? copy.stamps.owner.fullNote : copy.stamps.owner.inactiveNote}</p>}
          </div>

          <StampCardFace account={account} />

          <section className="panel" style={{ padding: 16, display: "grid", gap: 9 }} aria-labelledby="owner-stamp-rewards">
            <h3 id="owner-stamp-rewards" style={{ fontSize: "calc(14.5px * var(--text-scale))", margin: 0 }}>{copy.stamps.owner.rewardsTitle}</h3>
            {!rewards.length && <p className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", margin: 0 }}>{copy.stamps.owner.noRewards}</p>}
            {rewards.map((reward) => (
              <div key={reward.key} className="panel-flat" style={{ padding: 11, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                <div style={{ display: "grid", gap: 3, flex: "1 1 180px" }}>
                  <strong style={{ fontSize: "calc(13.5px * var(--text-scale))" }}>{stampRewardLabel(reward.tier, reward.milestone)}</strong>
                  <span className="muted" style={{ fontSize: "calc(13px * var(--text-scale))" }}>{copy.stamps.cardLabel} {reward.card.index + 1} · {copy.stamps.reward} {reward.milestone} · {stampDate(reward.earnedAt)}</span>
                </div>
                <button type="button" className="btn btn-ghost" onClick={() => void act("reward", reward.cardIndex, reward.milestone)} disabled={busy}>
                  {busy ? copy.stamps.owner.rewarding : copy.stamps.owner.rewardCta}
                </button>
              </div>
            ))}
          </section>

          <details className="stamp-history" open>
            <summary>{copy.stamps.owner.historyTitle}</summary>
            {!history.length && <p className="muted">{copy.stamps.historyEmpty}</p>}
            <ol>
              {history.map((entry) => (
                <li key={entry.key}>
                  <time dateTime={new Date(entry.at).toISOString()}>{stampDate(entry.at)}</time>
                  <span>{stampEventLabel(entry.type)}{entry.milestone ? ` · ${stampRewardLabel(entry.card.tier, entry.milestone)}` : ""}</span>
                  <small>{copy.stamps.cardLabel} {entry.card.index + 1}</small>
                </li>
              ))}
            </ol>
          </details>
        </>
      )}
    </div>
  );
}
