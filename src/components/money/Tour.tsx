import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { copy } from "../../data/copy";

/**
 * The one-time walk-around for a new member.
 *
 * It shows once per browser, on the account page, the first time that browser holds an
 * active membership - whether it arrived by checkout or by a Google sign-in on a new
 * machine. The flag is deliberately in localStorage rather than on the server: the tour
 * belongs to the device, and a member who clears storage seeing it twice is cheaper
 * than a "tours: seen" row in KV per customer.
 */

const SEEN_KEY = "amp.tour.v1";

const steps = () => [
  {
    title: copy.tour.step1Title,
    body: copy.tour.step1Body,
    to: "/library",
    cta: "Browse the guides",
  },
  {
    title: copy.tour.step2Title,
    body: copy.tour.step2Body,
    to: "/account",
    cta: "Stay here",
  },
  {
    title: copy.tour.step3Title,
    body: copy.tour.step3Body,
    to: "/service",
    cta: "See the service",
  },
];

/** Whether this browser has already had the tour. */
export function tourSeen(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return true;
  }
}

export function Tour({ auto = false, onClose }: { auto?: boolean; onClose: () => void }) {
  const [step, setStep] = useState(0);

  useEffect(() => {
    try {
      localStorage.setItem(SEEN_KEY, "1");
    } catch {
      /* A private window can refuse; the tour simply shows again. */
    }
  }, []);

  const all = steps();
  const last = step >= all.length - 1;
  const current = all[Math.min(step, all.length - 1)];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={current.title}
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 90,
        display: "grid",
        placeItems: "center",
        padding: 20,
        background: "color-mix(in oklab, var(--bg) 72%, transparent)",
        backdropFilter: "blur(4px)",
      }}
    >
      <div
        className="panel"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: 420, width: "100%", padding: 22, display: "grid", gap: 14 }}
      >
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          {all.map((_, i) => (
            <span
              key={i}
              aria-hidden
              style={{
                width: 8,
                height: 8,
                borderRadius: 999,
                background: i <= step ? "var(--volt)" : "var(--line-strong)",
              }}
            />
          ))}
          <button
            type="button"
            className="muted"
            onClick={onClose}
            style={{ marginLeft: "auto", background: "none", border: 0, cursor: "pointer", fontSize: 12.5 }}
          >
            {copy.tour.dismiss}
          </button>
        </div>

        <div style={{ display: "grid", gap: 8 }}>
          <strong style={{ fontSize: 17.5, lineHeight: 1.3 }}>{current.title}</strong>
          <p className="muted" style={{ margin: 0, fontSize: 14.4, lineHeight: 1.65 }}>
            {current.body}
          </p>
        </div>

        <div style={{ display: "flex", gap: 9, alignItems: "center", flexWrap: "wrap" }}>
          {last ? (
            <Link to={current.to} className="btn btn-primary" onClick={onClose}>
              {copy.tour.doneCta}
            </Link>
          ) : (
            <>
              <button type="button" className="btn btn-primary" onClick={() => setStep(step + 1)}>
                {copy.tour.nextCta}
              </button>
              <Link to={current.to} className="btn btn-ghost" onClick={onClose}>
                {current.cta}
              </Link>
            </>
          )}
          {auto ? (
            <span className="muted" style={{ fontSize: 11.5, marginLeft: "auto" }}>
              Step {step + 1} of {all.length}
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}
