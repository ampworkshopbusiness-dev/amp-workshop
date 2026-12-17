import { useEffect, useRef, useState } from "react";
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

/*
 * What the dialog owes anybody who isn't using the mouse.
 *
 * It has been `aria-modal="true"` from the first commit while behaving like a plain
 * block of markup: Escape did nothing, Tab walked out into the account page behind the
 * scrim, and closing left the caret nowhere. A screen reader that believes the promise
 * gets a keyboard user with no way out except the dismiss button, which is the one
 * control that used to sit at 12.5px. Same three fixes every other dialog on the site
 * already makes (Photo, Glossary, SettingsDock) - Escape, a trap, and handing focus
 * back to whatever opened it.
 */
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

export function Tour({ auto = false, onClose }: { auto?: boolean; onClose: () => void }) {
  const [step, setStep] = useState(0);
  const card = useRef<HTMLDivElement>(null);
  /* The close handler changes identity on every parent render; the trap must not. */
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    try {
      localStorage.setItem(SEEN_KEY, "1");
    } catch {
      /* A private window can refuse; the tour simply shows again. */
    }
  }, []);

  useEffect(() => {
    const opened = document.activeElement as HTMLElement | null;
    const node = card.current;
    /*
     * `auto` splits one thing only: a tour the rider asked for takes the caret, a tour that
     * opened itself on a page load does not. Either way Escape and Tab are owned from here,
     * because an unsolicited dialog still has to be escapable.
     */
    if (!auto) node?.focus();

    function items(): HTMLElement[] {
      return Array.from(node?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.stopPropagation();
        closeRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const list = items();
      if (!list.length) return;
      const first = list[0];
      const last = list[list.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || active === node || !node?.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !node?.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      /* Back to the control that opened the tour, or to the page if it is gone. */
      if (opened && opened.isConnected) opened.focus();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto]);

  const all = steps();
  const last = step >= all.length - 1;
  const current = all[Math.min(step, all.length - 1)];

  return (
    <div className="fl-modal" onClick={() => closeRef.current()}>
      <div
        className="panel fl-plate fl-modal-card"
        ref={card}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="fl-modal-head">
          {/* The step count used to print only when the tour opened itself. It is the
              answer to "how many of these are there", so it prints on every path. */}
          <span className="fl-modal-count">
            Step {step + 1} of {all.length}
          </span>
          <span className="fl-modal-dots" aria-hidden>
            {all.map((_, i) => (
              <span key={i} className={`fl-dot${i <= step ? " is-on" : ""}`} />
            ))}
          </span>
          <button type="button" className="fl-modal-x" onClick={() => closeRef.current()}>
            {copy.tour.dismiss}
          </button>
        </div>

        <div className="fl-modal-block">
          <h2 className="fl-modal-title" id="tour-title">
            {current.title}
          </h2>
          <p className="fl-modal-body">{current.body}</p>
        </div>

        <div className="fl-modal-actions">
          {last ? (
            <Link to={current.to} className="btn btn-primary" onClick={() => closeRef.current()}>
              {copy.tour.doneCta}
            </Link>
          ) : (
            <>
              <button type="button" className="btn btn-primary" onClick={() => setStep(step + 1)}>
                {copy.tour.nextCta}
              </button>
              <Link to={current.to} className="btn btn-ghost" onClick={() => closeRef.current()}>
                {current.cta}
              </Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
