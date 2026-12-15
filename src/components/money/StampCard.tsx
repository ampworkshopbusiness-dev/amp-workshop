import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { copy } from "../../data/copy";
import {
  fetchStampCard,
  stampDate,
  stampEventLabel,
  stampRewardLabel,
  stampRewardStatusLabel,
  stampStatusLabel,
  stampTierLabel,
  type StampAccount,
  type StampCardData,
  type StampEventType,
  type StampMilestone,
  type StampReward,
  type StampTier,
} from "../../lib/stamps";

const MILESTONES: StampMilestone[] = [2, 4, 5];
const TONES: Record<StampTier, string> = {
  free: "var(--cyan)",
  monthly: "var(--volt)",
  yearly: "var(--violet)",
};

function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""));
}

function Bolt({ className = "" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 32 32" aria-hidden="true">
      <path d="M18.8 2.5 6.9 18.1h7.2l-1 11.4 12-15.7h-7.3l1-11.3Z" fill="currentColor" />
    </svg>
  );
}

function CopyCode({ code }: { code: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code);
      setState("copied");
    } catch {
      setState("failed");
    }
  }
  return (
    <div className="stamp-code">
      <div>
        <span className="stamp-micro">{copy.stamps.codeLabel}</span>
        <strong>{code}</strong>
      </div>
      <button type="button" className="btn btn-ghost stamp-copy" onClick={() => void copyCode()}>
        {state === "copied" ? copy.stamps.copiedCode : copy.stamps.copyCode}
      </button>
      {state === "failed" && <span className="stamp-copy-error">{copy.stamps.copyFailed}</span>}
    </div>
  );
}

function StampSlots({ card }: { card: StampCardData }) {
  const boosted = card.tier === "yearly" && card.index === 1 && card.events.some((event) => event.type === "boost");
  return (
    <div className="stamp-slots" style={{ "--slot-count": card.maxStamps } as CSSProperties}>
      {Array.from({ length: card.maxStamps }, (_, i) => {
        const number = i + 1;
        const filled = number <= card.stamps;
        const milestone = MILESTONES.includes(number as StampMilestone);
        const reward = milestone ? stampRewardLabel(card.tier, number as StampMilestone) : "";
        const isBoost = boosted && number === 1;
        return (
          <div
            key={number}
            className={`stamp-slot${filled ? " is-filled" : ""}${milestone ? " is-milestone" : ""}${isBoost ? " is-boost" : ""}`}
            aria-label={`${copy.stamps.stamp} ${number}${filled ? `: ${isBoost ? copy.stamps.boost : copy.stamps.statuses.active}` : ""}${reward ? `. ${reward}` : ""}`}
          >
            <span className="stamp-slot-number">{String(number).padStart(2, "0")}</span>
            <Bolt className="stamp-bolt" />
            <span className="stamp-slot-label">{isBoost ? copy.stamps.boost : milestone ? copy.stamps.reward : copy.stamps.stamp}</span>
            {milestone && <span className="stamp-slot-reward">{reward}</span>}
          </div>
        );
      })}
    </div>
  );
}

function CardStatus({ card }: { card: StampCardData }) {
  let body = copy.stamps.activeBody;
  if (card.status === "frozen") body = copy.stamps.frozenBody;
  if (card.status === "completed") body = card.tier === "free" ? copy.stamps.freeCompletedBody : copy.stamps.completedBody;
  if (card.status === "expired") body = card.tier === "free" ? copy.stamps.freeExpiredBody : copy.stamps.expiredBody;
  const next = MILESTONES.find((milestone) => milestone > card.stamps);
  const nextReward = next && card.status === "active" ? fill(copy.stamps.nextReward, { reward: stampRewardLabel(card.tier, next) }) : "";
  return (
    <div className={`stamp-status is-${card.status}`}>
      <p>{body}</p>
      {nextReward && <strong>{nextReward}</strong>}
    </div>
  );
}

export function StampCardFace({ account }: { account: StampAccount }) {
  const card = account.cards[account.currentCard] ?? account.cards[account.cards.length - 1];
  if (!card) return null;
  const progress = Math.min(100, Math.round((card.stamps / card.maxStamps) * 100));
  return (
    <div className={`stamp-card-face tier-${card.tier} status-${card.status}`} style={{ "--stamp-tone": TONES[card.tier] } as CSSProperties}>
      <div className="stamp-card-grid" aria-hidden="true" />
      <div className="stamp-card-sheen" aria-hidden="true" />
      <div className="stamp-card-content">
        <div className="stamp-card-top">
          <div>
            <span className="stamp-micro">{copy.stamps.title}</span>
            <h3>{stampTierLabel(card.tier)}</h3>
          </div>
          <div className="stamp-card-badges">
            <span className="stamp-card-number">{copy.stamps.cardLabel} {String(card.index + 1).padStart(2, "0")}</span>
            <span className={`chip stamp-status-chip is-${card.status}`}>{stampStatusLabel(card.status)}</span>
          </div>
        </div>

        <StampSlots card={card} />

        <div className="stamp-progress-row">
          <span>{fill(copy.stamps.progress, { stamps: card.stamps, max: card.maxStamps })}</span>
          <span>{progress}%</span>
        </div>
        <div className="stamp-progress" role="progressbar" aria-valuemin={0} aria-valuemax={card.maxStamps} aria-valuenow={card.stamps} aria-label={fill(copy.stamps.progress, { stamps: card.stamps, max: card.maxStamps })}>
          <span style={{ width: `${progress}%` }} />
        </div>

        <CardStatus card={card} />

        <div className="stamp-card-meta">
          <span>{copy.stamps.expiresOn}: <strong>{stampDate(card.expiresAt)}</strong></span>
          {account.paidThrough > 0 && <span>{copy.stamps.paidThrough}: <strong>{stampDate(account.paidThrough)}</strong></span>}
        </div>
        {card.tier === "yearly" && card.index === 1 && <p className="stamp-boost-note"><Bolt />{copy.stamps.boostNote}</p>}
        <CopyCode code={account.code} />
      </div>
    </div>
  );
}

type WalletReward = StampReward & { card: StampCardData; key: string };

function RewardWallet({ account }: { account: StampAccount }) {
  const rewards = useMemo<WalletReward[]>(
    () =>
      account.cards
        .flatMap((card) => card.rewards.map((reward) => ({ ...reward, card, key: `${card.startedAt}-${reward.milestone}` })))
        .sort((a, b) => {
          if (a.status !== b.status) return a.status === "available" ? -1 : b.status === "available" ? 1 : 0;
          return b.earnedAt - a.earnedAt;
        }),
    [account.cards],
  );
  return (
    <section className="stamp-block" aria-labelledby="stamp-rewards-title">
      <div className="stamp-block-head">
        <h3 id="stamp-rewards-title">{copy.stamps.rewardsTitle}</h3>
        <p>{copy.stamps.rewardsLead}</p>
      </div>
      {!rewards.length ? (
        <p className="stamp-empty-inline">{copy.stamps.noRewards}</p>
      ) : (
        <div className="stamp-wallet">
          {rewards.map((reward) => (
            <article key={reward.key} className={`stamp-reward is-${reward.status}`}>
              <div className="stamp-reward-top">
                <span className="stamp-reward-milestone">{copy.stamps.reward} {reward.milestone}</span>
                <span className="chip">{stampRewardStatusLabel(reward.status)}</span>
              </div>
              <strong>{stampRewardLabel(reward.tier, reward.milestone)}</strong>
              <span className="muted">{stampTierLabel(reward.tier)} · {copy.stamps.cardLabel} {reward.card.index + 1}</span>
              <small>
                {reward.status === "used" && reward.usedAt
                  ? fill(copy.stamps.usedOn, { date: stampDate(reward.usedAt) })
                  : reward.status === "expired"
                    ? fill(copy.stamps.rewardExpiresOn, { date: stampDate(reward.card.expiresAt) })
                    : fill(copy.stamps.earnedOn, { date: stampDate(reward.earnedAt) })}
              </small>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function RewardLadder({ tier }: { tier: StampTier }) {
  return (
    <section className="stamp-block" aria-labelledby="stamp-ladder-title">
      <div className="stamp-block-head">
        <h3 id="stamp-ladder-title">{copy.stamps.ladderTitle}</h3>
        <p>{copy.stamps.ladderLead}</p>
      </div>
      <div className="stamp-ladder">
        {MILESTONES.map((milestone) => (
          <div key={milestone} className="stamp-ladder-item">
            <span className="stamp-ladder-number">{milestone}</span>
            <div>
              <small>{copy.stamps.reward} {milestone}</small>
              <strong>{stampRewardLabel(tier, milestone)}</strong>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function CardHistory({ account }: { account: StampAccount }) {
  const entries = account.cards
    .flatMap((card) =>
      card.events.map((event) => ({
        ...event,
        card,
        key: `${card.startedAt}-${event.at}-${event.type}-${event.milestone ?? 0}`,
      })),
    )
    .sort((a, b) => b.at - a.at)
    .slice(0, 30);
  return (
    <details className="stamp-history">
      <summary>{copy.stamps.historyTitle}</summary>
      {!entries.length ? (
        <p className="muted">{copy.stamps.historyEmpty}</p>
      ) : (
        <ol>
          {entries.map((entry) => (
            <li key={entry.key}>
              <time dateTime={new Date(entry.at).toISOString()}>{stampDate(entry.at)}</time>
              <span>
                {stampEventLabel(entry.type as StampEventType)}
                {entry.milestone ? ` · ${stampRewardLabel(entry.card.tier, entry.milestone)}` : ""}
              </span>
              <small>{copy.stamps.cardLabel} {entry.card.index + 1}</small>
            </li>
          ))}
        </ol>
      )}
    </details>
  );
}

export function StampCardSection({ code, identity }: { code: string; identity: string }) {
  const [account, setAccount] = useState<StampAccount | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!code && !identity) {
      setAccount(null);
      setState("idle");
      return;
    }
    setState("loading");
    setError("");
    try {
      setAccount(await fetchStampCard(code));
      setState("ready");
    } catch (err) {
      setError(err instanceof Error ? err.message : copy.stamps.owner.loadError);
      setState("error");
    }
  }, [code, identity]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section id="stamp-card" className="stamp-section" aria-labelledby="stamp-card-title">
      <div className="stamp-section-head">
        <div>
          <span className="stamp-kicker">{copy.stamps.previewKicker}</span>
          <h2 id="stamp-card-title">{copy.stamps.title}</h2>
          <p>{copy.stamps.lead}</p>
        </div>
        {account && (
          <button type="button" className="btn btn-ghost" onClick={() => void load()} disabled={state === "loading"}>
            {state === "loading" ? copy.stamps.loading : copy.stamps.owner.reloadCta}
          </button>
        )}
      </div>

      {state === "loading" && <p className="stamp-loading">{copy.stamps.loading}</p>}
      {state === "error" && (
        <div className="stamp-error" role="alert">
          <p>{error}</p>
          <button type="button" className="btn btn-ghost" onClick={() => void load()}>{copy.stamps.retry}</button>
        </div>
      )}
      {state === "idle" && (
        <div className="panel stamp-empty">
          <h3>{copy.stamps.emptyTitle}</h3>
          <p>{copy.stamps.emptyBody}</p>
          <div className="stamp-actions">
            <Link to="/labs" className="btn btn-primary">{copy.stamps.saveBikeCta}</Link>
            <a href="/api/auth/google" className="btn btn-ghost">{copy.stamps.signInCta}</a>
          </div>
        </div>
      )}
      {state === "ready" && account && (
        <div className="stamp-dashboard">
          <StampCardFace account={account} />
          <RewardWallet account={account} />
          <RewardLadder tier={account.tier} />
          <section className="stamp-block" aria-labelledby="stamp-rules-title">
            <div className="stamp-block-head">
              <h3 id="stamp-rules-title">{copy.stamps.rulesTitle}</h3>
            </div>
            <ul className="stamp-rules">
              {copy.stamps.rules.map((rule) => <li key={rule}>{rule}</li>)}
            </ul>
          </section>
          <CardHistory account={account} />
        </div>
      )}
    </section>
  );
}

export function StampCardExplainer() {
  return (
    <section className="stamp-preview" aria-labelledby="stamp-preview-title">
      <div className="stamp-preview-copy">
        <span className="stamp-kicker">{copy.stamps.previewKicker}</span>
        <h2 id="stamp-preview-title">{copy.stamps.previewTitle}</h2>
        <p>{copy.stamps.previewBody}</p>
        <Link to="/stamps" className="btn btn-primary">{copy.stamps.previewCta}</Link>
        <small>{copy.stamps.previewNote}</small>
      </div>
      <div className="stamp-preview-card" style={{ "--stamp-tone": TONES.free } as CSSProperties}>
        <div className="stamp-card-grid" aria-hidden="true" />
        <div className="stamp-card-sheen" aria-hidden="true" />
        <div className="stamp-preview-card-inner">
          <div className="stamp-card-top">
            <div>
              <span className="stamp-micro">{copy.stamps.title}</span>
              <h3>{copy.stamps.tiers.free}</h3>
            </div>
            <span className="stamp-card-number">{copy.stamps.cardLabel} 01</span>
          </div>
          <div className="stamp-slots" style={{ "--slot-count": 5 } as CSSProperties}>
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className={`stamp-slot${MILESTONES.includes((i + 1) as StampMilestone) ? " is-milestone" : ""}`}>
                <span className="stamp-slot-number">{String(i + 1).padStart(2, "0")}</span>
                <Bolt className="stamp-bolt" />
                <span className="stamp-slot-label">{MILESTONES.includes((i + 1) as StampMilestone) ? copy.stamps.reward : copy.stamps.stamp}</span>
              </div>
            ))}
          </div>
          <div className="stamp-preview-ladder">
            {MILESTONES.map((milestone) => (
              <span key={milestone}><b>{milestone}</b>{stampRewardLabel("free", milestone)}</span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
