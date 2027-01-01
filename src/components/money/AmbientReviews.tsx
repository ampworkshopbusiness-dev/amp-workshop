import { useEffect, useMemo, useRef, useState, type CSSProperties, type FocusEvent as ReactFocusEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Link } from "react-router-dom";
import { copy } from "../../data/copy";
import { usePrefs } from "../../lib/usePrefs";
import "../../styles/reviews.css";

/**
 * The owner's reviews, as a sheet that turns a page at a time.
 *
 * One component renders both the home teaser and the whole of `/reviews`: the parsing, the
 * rating read-out and the attribution are the same in both places.
 *
 * Rotation rules:
 *  - a page is three quotes on a wide screen, two on a tablet and one on a phone;
 *  - the outgoing page fades and shrinks out while the next one pops in, over a stage that
 *    is always as tall as its tallest page, so the section never changes height;
 *  - the reader gets previous, next and pause controls, and the page counter speaks only
 *    after a manual move;
 *  - rotation stops while the pointer is over the sheet or focus is inside it;
 *  - nothing rotates when reduced motion is on (device setting, or Motion set to Calm or Off).
 *
 * Nothing is invented here: every quote is `copy.reviews.items` verbatim, split only at the
 * em dash the data already carries, and the star count is read off the glyph run.
 */

/** How many quotes a page holds at each breakpoint. Matches the grid rules in home.css. */
function usePerView(): number {
  const [n, setN] = useState(3);
  useEffect(() => {
    const wide = matchMedia("(min-width: 1100px)");
    const mid = matchMedia("(min-width: 700px)");
    const sync = () => setN(wide.matches ? 3 : mid.matches ? 2 : 1);
    sync();
    wide.addEventListener("change", sync);
    mid.addEventListener("change", sync);
    return () => {
      wide.removeEventListener("change", sync);
      mid.removeEventListener("change", sync);
    };
  }, []);
  return n;
}

/**
 * A row in that data is one line: `★★★★★ “quote” — Name`.
 *
 * `note` drops the attribution it used to swallow, `who` is the name the owner was given.
 * A row with no dash keeps its whole text in `note` and renders without an attribution line
 * rather than being assigned a name.
 */
function parts(line: string): { stars: string; note: string; who: string } {
  const found = /^(★+)\s*(.*)$/.exec(line);
  const stars = found ? found[1] : "★★★★★";
  const text = (found ? found[2] : line).trim();
  const dash = /^(.*)\s+[—–-]\s+(.*)$/.exec(text);
  return dash ? { stars, note: dash[1].trim(), who: dash[2].trim() } : { stars, note: text, who: "" };
}

function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

const ROTATE_MS = 5500;

export function AmbientReviews({ teaser = false }: { teaser?: boolean }) {
  const every = copy.reviews.items;
  const perView = usePerView();
  const prefs = usePrefs();

  const [page, setPage] = useState(0);
  const [epoch, setEpoch] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [still, setStill] = useState(false);
  const region = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const mq = matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setStill(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const pages = useMemo(() => chunk(every, perView), [every, perView]);
  const at = pages.length ? Math.min(page, pages.length - 1) : 0;

  /* Rotation only when nothing else is going on: no reduced motion, no pause, no pointer or
     focus on the sheet. */
  const motionOk = !still && prefs.motion !== "off" && prefs.motion !== "calm";
  const auto = motionOk && !paused && !hover && !focus && pages.length > 1;

  useEffect(() => {
    if (!auto) return;
    const id = window.setInterval(() => setPage((p) => (p + 1) % pages.length), ROTATE_MS);
    return () => window.clearInterval(id);
  }, [auto, pages.length, epoch]);

  /* Scrolling deals the cards: they start as a tilted stack and lie flat once the section is in view. */
  useEffect(() => {
    const el = region.current;
    if (!el) return;
    if (!motionOk) {
      el.style.removeProperty("--deal");
      return;
    }
    let raf = 0;
    const read = () => {
      raf = 0;
      const box = el.getBoundingClientRect();
      const into = (innerHeight - box.top) / (innerHeight * 0.75);
      el.style.setProperty("--deal", (1 - Math.min(1, Math.max(0, into))).toFixed(3));
      const through = (innerHeight - box.top) / (innerHeight + box.height);
      el.style.setProperty("--through", Math.min(1, Math.max(0, through)).toFixed(3));
    };
    const ask = () => {
      raf ||= requestAnimationFrame(read);
    };
    read();
    addEventListener("scroll", ask, { passive: true });
    addEventListener("resize", ask);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener("scroll", ask);
      removeEventListener("resize", ask);
    };
  }, [motionOk]);

  /* Keep the page in range when the breakpoint changes the number of pages. */
  useEffect(() => {
    if (page > pages.length - 1) setPage(0);
  }, [page, pages.length]);

  if (!every.length) return null;

  const step = (dir: 1 | -1) => {
    setPage((at + dir + pages.length) % pages.length);
    setEpoch((e) => e + 1);
  };

  /** A glint sits under the pointer and slides across the card with it. */
  const glint = (e: ReactPointerEvent<HTMLLIElement>) => {
    if (e.pointerType !== "mouse") return;
    const box = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--gx", `${(((e.clientX - box.left) / box.width) * 100).toFixed(1)}%`);
    e.currentTarget.style.setProperty("--gy", `${(((e.clientY - box.top) / box.height) * 100).toFixed(1)}%`);
  };

  const onBlur = (e: ReactFocusEvent<HTMLElement>) => {
    const next = e.relatedTarget as Node | null;
    if (next && region.current?.contains(next)) return;
    setFocus(false);
  };

  const shown = Math.min(perView, every.length);
  const showPause = !motionOk || paused;

  return (
    <section
      id={teaser ? "home-reviews" : "all-reviews"}
      ref={region}
      className="page hmp-quotes"
      aria-labelledby="reviews-title"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocusCapture={() => setFocus(true)}
      onBlurCapture={onBlur}
    >
      <div className="hmp-quotes-head">
        <h2 id="reviews-title" className="t-kicker hmp-quotes-kicker">
          {copy.reviews.kicker}
        </h2>
        <p className="hmp-quotes-meta">
          {/* The number beside "quotes shown" is the number of rows on screen, so a capped
              teaser cannot imply the total is on this page. */}
          <span className="hmp-quotes-count">
            {shown} {shown === 1 ? "quote shown" : copy.reviews.panelCount}
          </span>
          <span className="hmp-quotes-src">{copy.reviews.summary}</span>
        </p>
      </div>

      <div
        className="hmp-q-carousel"
        role="group"
        aria-roledescription="carousel"
        aria-label={copy.reviews.panelTitle}
      >
        <div className="hmp-q-stage">
          {pages.map((group, pi) => {
            const active = pi === at;
            const first = pi * perView + 1;
            const last = Math.min(every.length, (pi + 1) * perView);
            return (
              <div
                key={perView + ":" + pi}
                className="hmp-q-slide"
                data-active={active ? "true" : undefined}
                aria-hidden={!active}
                role="group"
                aria-roledescription="slide"
                aria-label={`Reviews ${first} to ${last} of ${every.length}`}
              >
                <ul className="hmp-quote-list">
                  {group.map((line, n) => {
                    const { stars, note, who } = parts(line);
                    return (
                      <li className="hmp-quote" key={line} onPointerMove={glint} style={{ "--n": n - (group.length - 1) / 2, "--i": n } as CSSProperties}>
                        {/* The glyph run is the rating; the sentence after it is the rating said
                            out loud, so a reader hears a score rather than five shapes. */}
                        <span className="hmp-q-stars" aria-hidden="true">
                          {[...stars].map((star, k) => (
                            <i key={k} style={{ "--k": k } as CSSProperties}>
                              {star}
                            </i>
                          ))}
                        </span>
                        <span className="hmp-sr">{stars.length} out of 5</span>
                        <p className="hmp-q-text">{note}</p>
                        {who ? <p className="hmp-q-who">{who}</p> : null}
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>

        <div className="hmp-q-controls">
          <div className="hmp-q-nav" role="group" aria-label="Review pages">
            <button
              type="button"
              className="hmp-q-ctl"
              onClick={() => step(-1)}
              aria-label="Previous reviews"
              title="Previous reviews"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path d="M14.5 6 8.5 12l6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <span className="hmp-q-page" aria-live={auto ? "off" : "polite"}>
              Page {at + 1} of {pages.length}
            </span>
            <button
              type="button"
              className="hmp-q-ctl"
              onClick={() => step(1)}
              aria-label="Next reviews"
              title="Next reviews"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path d="M9.5 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </div>
          <button
            type="button"
            className="hmp-q-ctl hmp-q-toggle"
            onClick={() => {
              setPaused((p) => !p);
              setEpoch((e) => e + 1);
            }}
            disabled={!motionOk}
            aria-pressed={paused}
            aria-label={
              !motionOk
                ? "Automatic review rotation is off while reduced motion is on"
                : paused
                  ? "Start automatic review rotation"
                  : "Pause automatic review rotation"
            }
            title={
              !motionOk
                ? "Rotation is off while reduced motion is on"
                : paused
                  ? "Start automatic rotation"
                  : "Pause automatic rotation"
            }
          >
            {showPause && motionOk ? (
              <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path d="M8 5.5v13l11-6.5-11-6.5Z" fill="currentColor" />
              </svg>
            ) : !motionOk ? (
              <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path d="M5 12h14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
              </svg>
            ) : (
              <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" />
              </svg>
            )}
            <span>{!motionOk ? "Off" : paused ? "Start" : "Pause"}</span>
          </button>
        </div>
      </div>

      {teaser ? (
        <>
          <p className="hmp-quotes-note">
            {copy.reviews.teaserNoteBefore}
            {shown}
            {copy.reviews.teaserNoteMiddle}
            {every.length}
            {copy.reviews.teaserNoteAfter}
          </p>
          <p className="hmp-quotes-more">
            <Link className="btn btn-ghost" to="/reviews">
              {copy.reviews.seeAllBefore}
              {every.length}
              {copy.reviews.seeAllAfter}
            </Link>
            <Link className="btn btn-primary" to="/reviews#leave-a-review">
              {copy.reviews.formTitle}
            </Link>
          </p>
          <p className="hmp-quotes-note">{copy.reviews.panelLead}</p>
        </>
      ) : null}
    </section>
  );
}
