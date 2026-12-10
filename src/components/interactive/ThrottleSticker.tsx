import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { copy } from "../../data/copy";
import { BuildRig, STOCK_RIG } from "../anim/rig";
import type { BuildRigSpec } from "../anim/types";
import { useLabField } from "../../lib/customer";
import type { LabId } from "./LabTabs";

const t = copy.labs.throttle;

const FRAME = "var(--line-strong)";
const STRUCT = "var(--art-2)";
const STEEL = "var(--art-3)";
const ACCENT = "var(--accent)";
const VOLT = "var(--volt)";
const INFO = "var(--info)";

/*
 * The same grip the speed lab's scene draws, at the same angles, because two drawings of one handle
 * that disagree about how far it turns is worse than a second handle. A full twist is 13 degrees of
 * grip, 150 degrees of end-cap dot, 34 units of travelling tread and 8 units of hand lift - the
 * numbers throttle.tsx derives from the barrel's own circumference. Only the grip fits inside a
 * 200px sticker, so the forearm and the riser stay in the scene.
 */
const TWIST_DEG = 13;
const CAP_DEG = 150;
const TREAD_UNITS = 34;
const HAND_LIFT = 8;
const GRIP = "178 100";
const CAP = "215 100";

const clamp = (v: number) => Math.max(0, Math.min(100, v));

/**
 * The twist grip and the bike it drives, floating over every lab.
 *
 * A vertical bar the reader drags, and a grip that turns under their finger while they do it. The
 * sticker follows the page so the drawing stays on screen while the controls scroll past; the X
 * drops it back into the page's own flow rather than deleting it, because the reader asked for the
 * grip to stop travelling with them, not to disappear.
 *
 * It quotes a speed, and that speed is `topMph` at the twist shown - where the bike is going, not
 * what the bike can do. The lab's own tiles keep describing the ceiling, so a demo handle cannot
 * quietly redefine the build.
 *
 * The bike underneath is the payoff for the drag, and it is `BuildRig` itself - the drawing the
 * labs already show, cropped to the machine and rolling on the number the bar sets. So one card
 * holds cause and effect instead of two floating panels competing for a phone, and one bike serves
 * the whole site instead of a second drawing that could disagree with the first.
 */
export function ThrottleSticker({ lab, topMph, rig }: { lab: LabId; topMph: number; rig?: BuildRigSpec }) {
  const [open, setOpen] = useLabField(lab, "throttle", 0);
  const [docked, setDocked] = useLabField(lab, "throttleDocked", 0);
  const track = useRef<HTMLDivElement>(null);
  /* The portal target does not exist while the page is being pre-rendered in Node. */
  const [inBrowser, setInBrowser] = useState(false);
  useEffect(() => setInBrowser(true), []);

  const pct = Math.round(clamp(Number(open) || 0));
  const f = pct / 100;
  const mph = topMph * f;
  /* The drawing is the lab's own bike when the lab has one, and the stock moped otherwise. */
  const bikeNote = rig ? t.bikeNotePicked : t.bikeNote;

  /** One path for pointer and touch: the bar is vertical, so only the Y matters. */
  const seek = (clientY: number) => {
    const box = track.current?.getBoundingClientRect();
    if (!box || box.height <= 0) return;
    setOpen(Math.round(clamp(((box.bottom - clientY) / box.height) * 100)));
  };

  const onKey = (event: React.KeyboardEvent) => {
    const step = event.shiftKey ? 1 : 5;
    const moves: Record<string, number> = {
      ArrowUp: step,
      ArrowRight: step,
      ArrowDown: -step,
      ArrowLeft: -step,
      PageUp: 20,
      PageDown: -20,
    };
    if (event.key in moves) {
      event.preventDefault();
      setOpen(clamp(pct + moves[event.key]));
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      setOpen(event.key === "Home" ? 0 : 100);
    }
  };

  const sticker = (
    <div
      className="throttle-sticker"
      style={{
        position: docked ? "relative" : "fixed",
        ...(docked
          ? {}
          : {
              right: "max(12px, env(safe-area-inset-right))",
              bottom: "max(78px, calc(env(safe-area-inset-bottom) + 66px))",
              zIndex: 41,
            }),
        width: docked ? "100%" : 200,
        maxWidth: 200,
        border: `1px solid color-mix(in oklab, ${VOLT} ${pct > 0 ? 46 : 24}%, var(--line))`,
        background: "linear-gradient(150deg, color-mix(in oklab, var(--panel) 94%, transparent), color-mix(in oklab, var(--well) 96%, transparent))",
        backdropFilter: "blur(6px)",
        WebkitBackdropFilter: "blur(6px)",
        borderRadius: 12,
        boxShadow: `0 8px 22px -12px color-mix(in oklab, ${VOLT} ${30 + f * 40}%, transparent)`,
        padding: "7px 9px 8px",
        touchAction: "none",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <span
          style={{
            width: 5,
            height: 5,
            borderRadius: "999px",
            background: pct > 0 ? VOLT : "var(--muted)",
            boxShadow: pct > 0 ? `0 0 6px color-mix(in oklab, ${VOLT} 60%, transparent)` : "none",
            flexShrink: 0,
          }}
        />
        <span className="t-kicker" style={{ margin: 0, fontSize: 9.8, whiteSpace: "nowrap" }}>
          {t.title}
        </span>
        <button
          type="button"
          onClick={() => setDocked(docked ? 0 : 1)}
          aria-label={docked ? t.pinTip : t.dockTip}
          title={docked ? t.pinTip : t.dockTip}
          style={{
            marginLeft: "auto",
            width: 24,
            height: 24,
            borderRadius: 7,
            border: `1px solid color-mix(in oklab, ${FRAME} 60%, transparent)`,
            background: "color-mix(in oklab, var(--well-deep) 70%, transparent)",
            color: "var(--muted)",
            fontSize: 13,
            lineHeight: 1,
            cursor: "pointer",
          }}
        >
          {docked ? "+" : "×"}
        </button>
      </div>

      <div style={{ display: "flex", alignItems: "stretch", gap: 8, marginTop: 6 }}>
        <div
          ref={track}
          className="throttle-track"
          role="slider"
          tabIndex={0}
          aria-label={`${t.sliderBefore}${pct}${t.sliderAfter}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          aria-valuetext={`${pct}% ${t.gripWord} · ${mph.toFixed(1)} mph`}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            seek(event.clientY);
          }}
          onPointerMove={(event) => {
            if (event.buttons !== 0 || event.pointerType === "touch") seek(event.clientY);
          }}
          onKeyDown={onKey}
          style={{
            position: "relative",
            width: 30,
            minHeight: 92,
            borderRadius: 8,
            border: `1px solid color-mix(in oklab, ${VOLT} 30%, var(--line))`,
            background: `linear-gradient(to top, color-mix(in oklab, ${VOLT} 44%, transparent) ${pct}%, color-mix(in oklab, var(--well-deep) 82%, transparent) ${pct}%)`,
            cursor: "ns-resize",
            flexShrink: 0,
          }}
        >
          <div
            style={{
              position: "absolute",
              left: 2,
              right: 2,
              /* Centred on the fill line, but kept inside the track: at 0 or 100 the unclamped
                 offset pushed half the thumb into the figure row below it. */
              bottom: `clamp(0px, calc(${pct}% - 6px), calc(100% - 12px))`,
              height: 12,
              borderRadius: 5,
              background: ACCENT,
              border: `1px solid ${FRAME}`,
              boxShadow: `0 0 10px -2px color-mix(in oklab, ${VOLT} 70%, transparent)`,
            }}
          />
        </div>

        <svg viewBox="118 58 142 70" aria-hidden="true" style={{ width: "100%", minWidth: 0, height: "auto" }}>
          <clipPath id="sticker-barrel">
            <rect x="138" y="87" width="78" height="26" rx="13" />
          </clipPath>

          {/* the world going past, brightest once the grip is genuinely open */}
          <g opacity={0.12 + f * 0.7}>
            {[128, 150].map((x) => (
              <line key={x} x1={x} y1="62" x2={x} y2="124" stroke={INFO} strokeWidth="2.2" strokeDasharray="22 20" strokeDashoffset={-f * 42} />
            ))}
          </g>

          <path d="M118 100 H142" stroke={STEEL} strokeWidth="9" strokeLinecap="round" fill="none" />

          <g transform={`rotate(${-TWIST_DEG * f} ${GRIP})`}>
            <path d="M140 100 H214" stroke={STEEL} strokeWidth="28" strokeLinecap="round" fill="none" />
            <path d="M140 100 H214" stroke={STRUCT} strokeWidth="24" strokeLinecap="round" fill="none" />
            <g clipPath="url(#sticker-barrel)">
              <g transform={`translate(${TREAD_UNITS * f} 0)`}>
                {[112, 134, 156, 178, 200, 222].map((x) => (
                  <path key={x} d={`M${x} 86 L${x - 15} 114`} stroke={STEEL} strokeWidth="3" opacity="0.85" />
                ))}
              </g>
            </g>
            <circle cx="215" cy="100" r="9" fill="var(--well-deep)" stroke={STEEL} strokeWidth="2" />
            <g transform={`rotate(${CAP_DEG * f} ${CAP})`}>
              <circle cx="215" cy="92" r="2.6" fill={VOLT} />
            </g>
            {/* one flat mass for the hand, the way the scene draws it - never separate fingers */}
            <g transform={`translate(0 ${-HAND_LIFT * f})`}>
              <rect x="177" y="74" width="37" height="34" rx="14" fill={ACCENT} />
              {[189, 197, 205].map((x) => (
                <path key={x} d={`M${x} 104 Q${x + 1} 96 ${x + 3} 92`} stroke={FRAME} strokeWidth="1.4" opacity="0.32" fill="none" />
              ))}
            </g>
          </g>

          <g opacity={f < 0.15 ? 0 : (f - 0.15) / 0.85} transform={`translate(${f * 10} 0)`}>
            {[
              [232, 88, 14],
              [230, 100, 20],
              [232, 112, 14],
            ].map(([x, y, len]) => (
              <path key={y} d={`M${x} ${y} h${len}`} stroke={VOLT} strokeWidth="2.6" strokeLinecap="round" />
            ))}
          </g>
        </svg>
      </div>

      <BuildRig label={bikeNote} noScenery rig={{ ...(rig ?? STOCK_RIG), spin: pct }} />
      <div style={{ fontSize: 10, color: "var(--muted)", whiteSpace: "nowrap", marginTop: 2 }}>
        {bikeNote}
      </div>

      <div style={{ display: "flex", alignItems: "baseline", gap: 5, marginTop: 5, whiteSpace: "nowrap" }}>
        <span className="t-num" style={{ fontFamily: "var(--font-mono)", fontSize: 19, color: VOLT, lineHeight: 1.1 }}>
          {mph.toFixed(1)}
        </span>
        <span style={{ fontSize: 11, color: "var(--muted)" }}>mph</span>
        <span style={{ fontSize: 10.5, color: "var(--muted)", marginLeft: "auto" }}>
          {pct}% {t.gripWord}
        </span>
      </div>
      <div style={{ fontSize: 10.5, color: "var(--muted)", whiteSpace: "nowrap" }}>
        {topMph.toFixed(1)} {t.atFull}
      </div>
      <p className="muted" style={{ margin: "5px 0 0", fontSize: 10.8, lineHeight: 1.4 }}>
        {t.hint}
      </p>
    </div>
  );

  /*
   * Pinned, the sticker is moved to `document.body` rather than left in the lab. `position: fixed`
   * is only fixed relative to the nearest transformed ancestor, and the lab panels animate
   * themselves with a transform, so in place it parked at the bottom of the page - measured at
   * y=6083 - instead of following the reader.
   */
  return !docked && inBrowser ? createPortal(sticker, document.body) : sticker;
}
