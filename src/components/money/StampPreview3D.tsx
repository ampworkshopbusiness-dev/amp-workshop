import { useEffect, useRef, useState, type CSSProperties } from "react";
import { copy } from "../../data/copy";
import { getPrefs, subscribe } from "../../lib/prefs";
import {
  stampRewardLabel,
  stampTierLabel,
  type StampMilestone,
  type StampTier,
} from "../../lib/stamps";
import "../../styles/stamp3d.css";
import "../../styles/passes.css";

/**
 * The stamp card preview on /passes, as a collectible you can hold rather than a
 * table of rewards. Every number and label comes from `copy.stamps.rewards` and
 * `stampRewardLabel`, so the card can never promise a payout the real card does not
 * pay - the same rule the text ladder it replaces followed.
 *
 * Motion is layered and cheap: the card floats a few pixels, tilts under a fine
 * pointer (transform only, driven by one rAF while the pointer moves), and each
 * tap stamps the next slot with a ring pulse. Reduced motion, `calm` and `off`
 * drop the tilt and the decoration; the tabs, rewards and stamp button still work
 * and the card text is static DOM, so it survives prerendering and screen readers.
 */

const MILESTONES: StampMilestone[] = [2, 4, 5];
const TIERS: StampTier[] = ["free", "monthly", "yearly"];
const TONES: Record<StampTier, string> = {
  free: "var(--tier-free)",
  monthly: "var(--tier-monthly)",
  yearly: "var(--tier-yearly)",
};
const SLOTS = 5;
/** Start with the first milestone reached so the card shows both states at rest. */
const START_STAMPED = 2;

function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""));
}

function Bolt({ className = "" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <path d="M18.8 2.5 6.9 18.1h7.2l-1 11.4 12-15.7h-7.3l1-11.3Z" fill="currentColor" />
    </svg>
  );
}

function motionAllowed(): boolean {
  if (typeof matchMedia === "undefined") return false;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return false;
  return getPrefs().motion === "full";
}

/** The flip between tier designs needs motion only; on touch it still flips. */
function flipAllowed(): boolean {
  if (typeof matchMedia === "undefined") return false;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  return getPrefs().motion === "full";
}

export function StampPreview3D() {
  const [tier, setTier] = useState<StampTier>("free");
  const [stamped, setStamped] = useState(START_STAMPED);
  const [pulse, setPulse] = useState(0);
  const [justReset, setJustReset] = useState(false);
  const [phase, setPhase] = useState<"idle" | "out" | "in">("idle");
  const pendingRef = useRef<StampTier | null>(null);
  const timersRef = useRef<number[]>([]);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);

  const clearTimers = () => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
  };
  useEffect(() => clearTimers, []);

  const nextMilestone = MILESTONES.find((m) => m > stamped) ?? null;

  const stampNext = () => {
    if (phase !== "idle") return;
    if (stamped >= SLOTS) {
      setStamped(0);
      setJustReset(true);
    } else {
      setStamped(stamped + 1);
      setJustReset(false);
    }
    setPulse((p) => p + 1);
  };

  /**
   * Switching the plan preview flips the card: the current face turns edge-on, the
   * selected design replaces it at the midpoint, and the new face turns back in.
   * This is preview state only - it never buys, changes or resets anything. Reduced
   * motion (and Calm/Off) swap the design directly.
   */
  const pickTier = (next: StampTier) => {
    if (next === tier && phase === "idle") return;
    setJustReset(false);
    clearTimers();
    if (!flipAllowed()) {
      pendingRef.current = null;
      setPhase("idle");
      setTier(next);
      return;
    }
    pendingRef.current = next;
    setPhase("out");
    timersRef.current.push(
      window.setTimeout(() => {
        if (pendingRef.current) setTier(pendingRef.current);
        setPhase("in");
        timersRef.current.push(
          window.setTimeout(() => {
            pendingRef.current = null;
            setPhase("idle");
          }, 230),
        );
      }, 180),
    );
  };

  /* Tilt and glare follow a fine pointer. One rAF runs only while the pointer is on
     the card, writes element-scoped custom properties, and stops on leave. */
  useEffect(() => {
    const stage = stageRef.current;
    const card = cardRef.current;
    if (!stage || !card) return;
    let raf = 0;
    let alive = true;
    const goal = { x: 0, y: 0 };
    const now = { x: 0, y: 0 };

    const apply = () => {
      card.style.setProperty("--ry", `${(now.x * 8).toFixed(2)}deg`);
      card.style.setProperty("--rx", `${(-now.y * 7).toFixed(2)}deg`);
      card.style.setProperty("--gx", `${(50 + now.x * 32).toFixed(1)}%`);
      card.style.setProperty("--gy", `${(42 + now.y * 32).toFixed(1)}%`);
    };
    const step = () => {
      raf = 0;
      if (!alive) return;
      now.x += (goal.x - now.x) * 0.16;
      now.y += (goal.y - now.y) * 0.16;
      apply();
      if (Math.abs(goal.x - now.x) + Math.abs(goal.y - now.y) > 0.004) {
        raf = requestAnimationFrame(step);
      }
    };
    const kick = () => {
      if (!raf && alive && motionAllowed()) raf = requestAnimationFrame(step);
    };
    const settle = () => {
      goal.x = 0;
      goal.y = 0;
      if (!motionAllowed()) {
        now.x = 0;
        now.y = 0;
        apply();
        return;
      }
      kick();
    };
    const onMove = (e: PointerEvent) => {
      if (!motionAllowed() || e.pointerType === "touch") return;
      const r = stage.getBoundingClientRect();
      if (!r.width || !r.height) return;
      goal.x = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width - 0.5) * 2));
      goal.y = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height - 0.5) * 2));
      kick();
    };

    stage.addEventListener("pointermove", onMove, { passive: true });
    stage.addEventListener("pointerleave", settle);
    stage.addEventListener("pointercancel", settle);
    const offPrefs = subscribe(() => {
      if (!motionAllowed()) settle();
    });
    return () => {
      alive = false;
      if (raf) cancelAnimationFrame(raf);
      stage.removeEventListener("pointermove", onMove);
      stage.removeEventListener("pointerleave", settle);
      stage.removeEventListener("pointercancel", settle);
      offPrefs();
    };
  }, []);

  const status = justReset
    ? copy.stamps.previewCardReset
    : stamped >= SLOTS
      ? copy.stamps.previewCardDone
      : nextMilestone
        ? fill(copy.stamps.nextReward, { reward: stampRewardLabel(tier, nextMilestone) })
        : copy.stamps.previewStampHint;

  return (
    <div className="stamp3d" data-tier={tier} style={{ "--stamp-tone": TONES[tier] } as CSSProperties}>
      <div className="stamp3d-head">
        <h3 id="stamp-preview-ladder" className="t-h3">
          {copy.stamps.previewLadderTitle}
        </h3>
        <p className="muted">{copy.stamps.previewLadderLead}</p>
      </div>

      <div className="stamp3d-tabs" role="group" aria-label={copy.stamps.previewTabsLabel}>
        {TIERS.map((t) => (
          <button
            key={t}
            type="button"
            className="stamp3d-tab"
            aria-pressed={t === tier}
            onClick={() => pickTier(t)}
            style={{ "--tab-tone": TONES[t] } as CSSProperties}
          >
            <span className="stamp3d-tab-dot" aria-hidden="true" />
            {stampTierLabel(t)}
          </button>
        ))}
      </div>

      <p className="stamp3d-tiernote" aria-live="polite">
        <strong>{stampTierLabel(tier)}</strong> {copy.stamps.cardNotes[tier]}
      </p>

      <div className="stamp3d-stage" ref={stageRef}>
        <div className="stamp3d-float">
          <div
            className={`stamp3d-card${phase !== "idle" ? ` is-flip-${phase}` : ""}`}
            ref={cardRef}
            data-tier={tier}
            onClick={stampNext}
            title={copy.stamps.previewStampHint}
          >
            <div className="stamp3d-inner">
              <span className="stamp3d-sheen" aria-hidden="true" />
              <span className="stamp3d-sparkles" aria-hidden="true" />

              <div className="stamp3d-top">
                <span className="stamp3d-brand">
                  <Bolt className="stamp3d-brand-bolt" />
                  Amp Workshop
                </span>
                <span className="stamp3d-chip">{stampTierLabel(tier)}</span>
              </div>

              <div
                className="stamp3d-slots"
                role="img"
                aria-label={fill(copy.stamps.progress, { stamps: stamped, max: SLOTS })}
              >
                {Array.from({ length: SLOTS }, (_, i) => {
                  const n = i + 1;
                  const on = n <= stamped;
                  const milestone = MILESTONES.includes(n as StampMilestone);
                  return (
                    <span
                      key={n}
                      className={`stamp3d-slot${on ? " is-on" : ""}${milestone ? " is-milestone" : ""}`}
                    >
                      <Bolt className="stamp3d-slot-bolt" />
                      {milestone ? (
                        <em className="stamp3d-slot-mark" aria-hidden="true">
                          {n}
                        </em>
                      ) : null}
                      {on && pulse > 0 && n === stamped ? (
                        <i key={`${pulse}-${n}`} className="stamp3d-pop" aria-hidden="true" />
                      ) : null}
                    </span>
                  );
                })}
              </div>

              <div className="stamp3d-rewards">
                {MILESTONES.map((m) => {
                  const on = stamped >= m;
                  return (
                    <div key={m} className={`stamp3d-reward${on ? " is-on" : ""}`}>
                      <span className="stamp3d-reward-k">
                        {copy.stamps.reward} {m}
                      </span>
                      <strong>{stampRewardLabel(tier, m)}</strong>
                      <span className="stamp3d-reward-state">
                        {on ? copy.stamps.previewUnlocked : copy.stamps.previewLocked}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="stamp3d-foot">
                <div className="stamp3d-bar" aria-hidden="true">
                  <i style={{ transform: `scaleX(${stamped / SLOTS})` }} />
                </div>
                <div className="stamp3d-status" aria-live="polite">
                  <strong>
                    {stamped} / {SLOTS} XP
                  </strong>{" "}
                  <span>{status}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="stamp3d-actions">
        <button type="button" className="btn btn-ghost stamp3d-btn" onClick={stampNext}>
          <Bolt />
          {copy.stamps.previewStampBtn}
        </button>
        <small className="muted">{copy.stamps.previewStampHint}</small>
      </div>

      <p className="stamp3d-notes">
        <small>{copy.stamps.previewStackNote}</small>
        <small>{copy.stamps.previewNote}</small>
      </p>
    </div>
  );
}
