import { useEffect, useRef, useState } from "react";
import { Suspense, lazy } from "react";

/**
 * "Why some guides cost money" - an inspectable 3D motor.
 *
 * The wrapper owns the part picker, the rotating controls and the WebGL fallback; the
 * three.js scene lives in GuideMotorInner.tsx and is only imported when this section
 * gets near the viewport. Compact part controls: one row of chips, one explanation at a
 * time. Every label is written for a first-time rider; no engineering jargon without a
 * plain sentence beside it.
 */

const Inner = lazy(() => import("./GuideMotorInner"));

export type MotorPart = "winds" | "shell" | "axle" | "wires";

const PARTS: { id: MotorPart; label: string; read: string }[] = [
  {
    id: "winds",
    label: "Windings",
    read: "Copper wire coiled around the steel core. Current through the coils makes a magnetic field.",
  },
  {
    id: "shell",
    label: "Magnets & shell",
    read: "Magnets glued inside the shell get pushed around by the coils, so the shell spins the wheel.",
  },
  {
    id: "axle",
    label: "Axle",
    read: "The steel shaft through the middle. It holds the motor to the frame or the wheel.",
  },
  {
    id: "wires",
    label: "Phase wires",
    read: "Three cables from the controller. They feed timed pulses of current to the coils.",
  },
];

/** Static cutaway used when WebGL is unavailable or fails to start. */
function MotorFallback({ part }: { part: MotorPart }) {
  const on = (p: MotorPart) => (part === p ? " is-on" : "");
  return (
    <div className="gm3d-fallback" data-part={part}>
      <svg viewBox="0 0 320 200" role="img" aria-label="Cutaway drawing of a hub motor: shell with magnets, copper windings, axle and three phase wires">
        <circle cx="160" cy="98" r="82" fill="none" stroke="var(--line-strong)" strokeWidth="2" />
        <circle cx="160" cy="98" r="72" fill="none" stroke="var(--line)" strokeWidth="1" strokeDasharray="4 5" />
        <g className={`gm3d-fb-part${on("shell")}`} stroke="var(--accent-hi)" fill="none" strokeWidth="4" strokeLinecap="round">
          {Array.from({ length: 16 }, (_, i) => {
            const a = (i / 16) * Math.PI * 2;
            return (
              <line
                key={i}
                x1={160 + Math.cos(a) * 72}
                y1={98 + Math.sin(a) * 72}
                x2={160 + Math.cos(a) * 80}
                y2={98 + Math.sin(a) * 80}
              />
            );
          })}
          <circle cx="160" cy="98" r="82" />
        </g>
        <g className={`gm3d-fb-part${on("winds")}`} stroke="var(--stamp-copper, #c87533)" fill="none" strokeWidth="5" strokeLinecap="round">
          <circle cx="160" cy="98" r="52" />
          {Array.from({ length: 12 }, (_, i) => {
            const a = (i / 12) * Math.PI * 2;
            return (
              <line
                key={i}
                x1={160 + Math.cos(a) * 32}
                y1={98 + Math.sin(a) * 32}
                x2={160 + Math.cos(a) * 52}
                y2={98 + Math.sin(a) * 52}
              />
            );
          })}
        </g>
        <g className={`gm3d-fb-part${on("axle")}`} stroke="var(--text-2)" fill="none" strokeWidth="7" strokeLinecap="round">
          <line x1="68" y1="98" x2="286" y2="98" />
        </g>
        <circle cx="160" cy="98" r="12" fill="var(--panel)" stroke="var(--line-strong)" strokeWidth="2" />
        <g className={`gm3d-fb-part${on("wires")}`} stroke="var(--accent)" fill="none" strokeWidth="4" strokeLinecap="round">
          <path d="M286 98c26 0 16 38 28 50" />
          <path d="M286 98c26 0 22 48 30 72" />
          <path d="M286 98c20 2 8 50 24 62" />
        </g>
        <text x="12" y="190" fill="var(--muted)" fontSize="11" fontFamily="var(--font-mono)">
          2D cutaway · WebGL is off
        </text>
      </svg>
    </div>
  );
}

export function GuideMotor3D() {
  const [shown, setShown] = useState(false);
  const [part, setPart] = useState<MotorPart>("winds");
  const [failed, setFailed] = useState(false);
  const [turn, setTurn] = useState(0);
  const host = useRef<HTMLDivElement | null>(null);

  /* Load the 3D scene only when the section gets near the viewport. */
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      setShown(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShown(true);
          io.disconnect();
        }
      },
      { rootMargin: "240px 0px" },
    );
    io.observe(el);
    const fallback = window.setTimeout(() => setShown(true), 2500);
    return () => {
      io.disconnect();
      window.clearTimeout(fallback);
    };
  }, []);

  const active = PARTS.find((p) => p.id === part) ?? PARTS[0];

  return (
    <div className="gm3d" ref={host} role="group" aria-label="Inspectable motor cutaway">
      <div className="gm3d-head">
        <strong>Inside the motor</strong>
        <span>Drag to turn it. Pick a part.</span>
      </div>

      <div
        className="gm3d-stage"
        tabIndex={0}
        role="application"
        aria-label="3D motor. Drag or use the arrow keys to turn it."
      >
        {failed ? (
          <MotorFallback part={part} />
        ) : shown ? (
          <Suspense fallback={<p className="gm3d-loading">Loading the motor…</p>}>
            <Inner part={part} turn={turn} onFail={() => setFailed(true)} />
          </Suspense>
        ) : (
          <p className="gm3d-loading">Scroll here to inspect the motor…</p>
        )}
        {!failed && <span className="gm3d-hint">Drag or arrow keys to turn</span>}
      </div>

      <div className="gm3d-wires">
        <div className="gm3d-parts" role="group" aria-label="Motor parts">
          {PARTS.map((p) => (
            <button
              key={p.id}
              type="button"
              className="gm3d-part-btn"
              aria-pressed={part === p.id}
              onClick={() => setPart(p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div className="gm3d-spin">
          <button type="button" aria-label="Turn motor left" onClick={() => setTurn((t) => t - 1)}>
            ↺
          </button>
          <button type="button" aria-label="Turn motor right" onClick={() => setTurn((t) => t + 1)}>
            ↻
          </button>
        </div>
      </div>

      <p className="gm3d-readout" aria-live="polite">
        <strong>{active.label}:</strong> {active.read}
      </p>
    </div>
  );
}
