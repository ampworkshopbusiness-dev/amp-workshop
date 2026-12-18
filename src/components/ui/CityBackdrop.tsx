import { useEffect, useRef, type CSSProperties } from "react";
import { onFrame, tier } from "../../lib/motion";
import { getPrefs, subscribe } from "../../lib/prefs";
import "../../styles/city-backdrop.css";

/**
 * The night city behind every page.
 *
 * Built from the street in the home hero: a deep navy sky, two block masses and a wet
 * street, but here the whole site lives in front of it instead of one section. Three
 * layers of hand-drawn skyline sit in a shallow CSS 3D stack, so a pointer tilts the
 * depth slightly and scroll pushes the layers at different rates. Stars drift and
 * twinkle on one small canvas, windows and neon flicker on the compositor, beacons
 * pulse, and a click on empty background sends a wave of light and a meteor across
 * the sky.
 *
 * Cost control:
 * - The skyline is static SVG generated once from a fixed seed; only opacity loops.
 * - The canvas draws at most 180 stars (42 on lean devices), capped at 1.5x DPR,
 *   driven by the shared motion kernel so it sleeps with the tab and the motion switch.
 * - Reduced motion and motion "off" stop every loop and draw one still frame. "Calm"
 *   drops the meteor, the sweep speed and the flash layer.
 * - No effect runs during render, so the prerendered HTML carries the full city.
 */

/* ------------------------------------------------------------------ skyline data */

const VW = 1440;
const VH = 420;

type WinTone = 0 | 1 | 2 | 3;
interface Win {
  x: number;
  y: number;
  w: number;
  h: number;
  tone: WinTone;
  anim: 0 | 1 | 2;
  delay: number;
  dur: number;
  op: number;
}
interface Bld {
  x: number;
  w: number;
  h: number;
  wins: Win[];
  antenna?: number;
  beacon?: boolean;
  neon?: { y: number; w: number; h: number; tone: 0 | 1 | 2 };
}

/** Deterministic PRNG: the prerendered SVG and the hydrated one must be identical. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeLayer(
  seed: number,
  count: number,
  hMin: number,
  hMax: number,
  kind: "far" | "mid" | "near",
): Bld[] {
  const rand = seeded(seed);
  const col = VW / count;
  const out: Bld[] = [];
  const cellX = kind === "mid" ? 17 : kind === "far" ? 14 : 26;
  const cellY = kind === "mid" ? 22 : kind === "far" ? 18 : 30;
  const winW = kind === "mid" ? 6 : kind === "far" ? 3 : 10;
  const winH = kind === "mid" ? 9 : kind === "far" ? 4 : 11;
  const lit = kind === "far" ? 0.32 : kind === "mid" ? 0.44 : 0.15;
  const twinkle = kind === "far" ? 0.18 : 0.3;
  const flicker = kind === "mid" ? 0.05 : 0;

  for (let i = 0; i < count; i++) {
    const w = Math.round(col * (0.8 + rand() * 0.5));
    const x = Math.round(i * col - (w - col) / 2);
    const h = Math.round(hMin + rand() * (hMax - hMin));
    const b: Bld = { x, w, h, wins: [] };
    const cols = Math.max(1, Math.floor((w - 12) / cellX));
    const rows = Math.max(1, Math.floor((h - 14) / cellY));
    const gapX = cols > 1 ? (w - 12 - winW) / (cols - 1) : 0;
    const gapY = rows > 1 ? (h - 14 - winH) / (rows - 1) : 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (rand() > lit) continue;
        const roll = rand();
        const anim: 0 | 1 | 2 = roll < flicker ? 2 : roll < flicker + twinkle ? 1 : 0;
        const toneRoll = rand();
        const tone: WinTone =
          kind === "near" ? 0 : toneRoll < 0.56 ? 0 : toneRoll < 0.82 ? 1 : toneRoll < 0.93 ? 2 : 3;
        b.wins.push({
          x: Math.round(6 + c * gapX),
          y: Math.round(9 + r * gapY),
          w: winW,
          h: winH,
          tone,
          anim,
          delay: -Math.round(rand() * 70) / 10,
          dur: 2.8 + Math.round(rand() * 40) / 10,
          op: 0.42 + Math.round(rand() * 48) / 100,
        });
      }
    }
    if (kind === "mid") {
      if (rand() < 0.42) {
        b.antenna = 22 + Math.round(rand() * 32);
        b.beacon = true;
      }
      if (rand() < 0.3 && w > 78) {
        b.neon = { y: 16 + Math.round(rand() * 40), w: Math.round(w * 0.42), h: 6, tone: rand() < 0.5 ? 1 : 2 };
      }
    }
    out.push(b);
  }
  return out;
}

const FAR = makeLayer(11, 16, 52, 150, "far");
const MID = makeLayer(29, 11, 128, 286, "mid");
const NEAR = makeLayer(53, 8, 150, 248, "near");

function Layer({ data, variant }: { data: Bld[]; variant: "far" | "mid" | "near" }) {
  return (
    <svg
      className={`city-svg city-svg--${variant}`}
      viewBox={`0 0 ${VW} ${VH}`}
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
      focusable="false"
    >
      {data.map((b, i) => (
        <g key={i}>
          {b.antenna ? (
            <line
              x1={b.x + b.w / 2}
              y1={VH - b.h}
              x2={b.x + b.w / 2}
              y2={VH - b.h - b.antenna}
              stroke={`var(--city-${variant})`}
              strokeWidth="2"
            />
          ) : null}
          {b.beacon ? (
            <circle
              className="city-beacon"
              cx={b.x + b.w / 2}
              cy={VH - b.h - (b.antenna ?? 0) - 3}
              r="3.4"
              fill="#ff4d6d"
              style={{ animationDelay: `${(-((i * 0.7) % 3.1)).toFixed(1)}s` } as CSSProperties}
            />
          ) : null}
          <rect x={b.x} y={VH - b.h} width={b.w} height={b.h} fill={`var(--city-${variant})`} />
          {variant === "mid" ? (
            <rect x={b.x + b.w * 0.16} y={VH - b.h - 7} width={b.w * 0.3} height="7" fill={`var(--city-${variant})`} />
          ) : null}
          {b.wins.map((w, j) => (
            <rect
              key={j}
              x={b.x + w.x}
              y={VH - b.h + w.y}
              width={w.w}
              height={w.h}
              className={`cw cw--t${w.tone}${w.anim === 1 ? " cw--tw" : w.anim === 2 ? " cw--flick" : ""}`}
              style={
                w.anim
                  ? ({ "--dl": `${w.delay}s`, "--wd": `${w.dur}s`, "--wo": w.op } as CSSProperties)
                  : { opacity: w.op }
              }
            />
          ))}
          {b.neon ? (
            <rect
              className={`city-neon city-neon--${b.neon.tone}`}
              x={b.x + b.w * 0.2}
              y={VH - b.h + b.neon.y}
              width={b.neon.w}
              height={b.neon.h}
              rx="2"
              style={{ animationDelay: `${(-((i * 1.3) % 5.2)).toFixed(1)}s` } as CSSProperties}
            />
          ) : null}
        </g>
      ))}
    </svg>
  );
}

/* ------------------------------------------------------------------ canvas stars */

interface Star {
  x: number;
  y: number;
  r: number;
  a: number;
  tw: number;
  ph: number;
  vx: number;
  vy: number;
  depth: number;
  tone: number;
  cross: boolean;
}
interface Meteor {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  age: number;
}

function buildStars(count: number): Star[] {
  const rand = seeded(90210);
  return Array.from({ length: count }, () => {
    const depth = 0.35 + rand() * 0.65;
    return {
      x: rand(),
      y: rand() * 0.8,
      r: 0.5 + rand() * 1.35 * depth,
      a: 0.3 + rand() * 0.6,
      tw: 0.5 + rand() * 1.5,
      ph: rand() * 6.283,
      vx: (rand() - 0.5) * 0.0022,
      vy: 0.0006 + rand() * 0.0018,
      depth,
      tone: rand(),
      cross: rand() > 0.9,
    };
  });
}

const INTERACTIVE = "a, button, input, textarea, select, label, summary, [role='button'], [contenteditable='true']";

/* ------------------------------------------------------------------ component */

export function CityBackdrop() {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const root = rootRef.current;
    const canvas = canvasRef.current;
    if (!root || !canvas) return;
    const c = canvas.getContext("2d");
    if (!c) return;

    let alive = true;
    let w = 0;
    let h = 0;
    let stars: Star[] = [];
    let meteors: Meteor[] = [];
    let time = 0;
    let nextMeteor = 3;
    let px = 0;
    let py = 0;
    let cx = 0;
    let cy = 0;
    let cys = 0;
    let lastW = 0;
    let lastH = 0;
    let offFrame: (() => void) | null = null;
    let pulseTimer = 0;
    let resizeTimer = 0;

    const calm = () => getPrefs().motion === "calm";

    const spawnMeteor = () => {
      if (meteors.length || calm() || tier() === "still") return;
      const dir = Math.random() > 0.5 ? 1 : -1;
      meteors.push({
        x: dir > 0 ? 0.04 + Math.random() * 0.42 : 0.54 + Math.random() * 0.42,
        y: 0.03 + Math.random() * 0.2,
        vx: dir * (0.4 + Math.random() * 0.22),
        vy: 0.15 + Math.random() * 0.09,
        life: 0.72,
        age: 0,
      });
    };

    const draw = (delta: number) => {
      const lvl = tier();
      const still = lvl === "still";
      if (!still) time += delta;
      const k = Math.min(1, delta * 7);
      cx += (px - cx) * k;
      cy += (py - cy) * k;
      const syTarget = still ? 0 : Math.min(1, (window.scrollY || 0) / 1600);
      cys += (syTarget - cys) * Math.min(1, delta * 5);
      root.style.setProperty("--cx", cx.toFixed(3));
      root.style.setProperty("--cy", cy.toFixed(3));
      root.style.setProperty("--cys", cys.toFixed(3));

      c.clearRect(0, 0, w, h);
      const low = calm();
      for (const s of stars) {
        if (!still) {
          const pace = low ? 0.45 : 1;
          s.x += s.vx * delta * pace;
          s.y += s.vy * delta * pace;
          if (s.y > 0.86) {
            s.y = -0.02;
            s.x = (s.x + 0.37) % 1;
          }
          if (s.x < -0.02) s.x = 1.02;
          else if (s.x > 1.02) s.x = -0.02;
        }
        const tw = still || low ? 0.84 : 0.55 + 0.45 * Math.sin(time * s.tw + s.ph);
        const alpha = Math.min(1, s.a * tw);
        const X = s.x * w + cx * s.depth * 16;
        const Y = s.y * h + cy * s.depth * 10 + cys * s.depth * 22;
        c.globalAlpha = alpha;
        c.fillStyle = s.tone > 0.88 ? "#ffd9a8" : s.tone < 0.16 ? "#a9d4ff" : "#eaf2ff";
        if (s.r < 0.85) {
          c.fillRect(X, Y, s.r * 1.8, s.r * 1.8);
        } else {
          c.beginPath();
          c.arc(X, Y, s.r, 0, 6.283);
          c.fill();
          if (s.cross && alpha > 0.55) {
            c.globalAlpha = alpha * 0.42;
            c.fillRect(X - s.r * 3.2, Y - 0.5, s.r * 6.4, 1);
            c.fillRect(X - 0.5, Y - s.r * 3.2, 1, s.r * 6.4);
          }
        }
      }

      if (!still) {
        nextMeteor -= delta;
        if (nextMeteor <= 0) {
          nextMeteor = 5 + Math.random() * 8;
          if (lvl === "full") spawnMeteor();
        }
        for (const m of meteors) {
          m.age += delta;
          const p = m.age / m.life;
          const X = (m.x + m.vx * m.age) * w;
          const Y = (m.y + m.vy * m.age) * h;
          const tail = Math.max(0, m.age - 0.13);
          const TX = (m.x + m.vx * tail) * w;
          const TY = (m.y + m.vy * tail) * h;
          const g = c.createLinearGradient(X, Y, TX, TY);
          g.addColorStop(0, `rgba(255,255,255,${Math.max(0, 1 - p) * 0.9})`);
          g.addColorStop(1, "rgba(255,255,255,0)");
          c.globalAlpha = 1;
          c.strokeStyle = g;
          c.lineWidth = 1.6;
          c.beginPath();
          c.moveTo(X, Y);
          c.lineTo(TX, TY);
          c.stroke();
        }
        if (meteors.length) meteors = meteors.filter((m) => m.age < m.life);
      } else if (meteors.length) {
        meteors = [];
      }
      c.globalAlpha = 1;
    };

    const sync = () => {
      if (!alive) return;
      if (offFrame) {
        offFrame();
        offFrame = null;
      }
      w = window.innerWidth;
      h = window.innerHeight;
      const lvl = tier();
      const dpr = Math.min(window.devicePixelRatio || 1, lvl === "full" ? 1.5 : 1);
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = lvl === "full" ? Math.min(180, Math.max(70, Math.round((w * h) / 9500))) : 42;
      if (stars.length !== count) stars = buildStars(count);
      lastW = w;
      lastH = h;
      if (lvl === "still") {
        px = 0;
        py = 0;
        cx = 0;
        cy = 0;
        cys = 0;
        draw(0);
      } else {
        offFrame = onFrame((_elapsed, delta) => draw(delta / 1000));
      }
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      px = (e.clientX / (w || 1)) * 2 - 1;
      py = (e.clientY / (h || 1)) * 2 - 1;
    };

    const onDown = (e: PointerEvent) => {
      if (tier() === "still") return;
      const target = e.target as Element | null;
      if (target && typeof target.closest === "function" && target.closest(INTERACTIVE)) return;
      root.classList.remove("is-pulse");
      void root.offsetWidth;
      root.classList.add("is-pulse");
      window.clearTimeout(pulseTimer);
      pulseTimer = window.setTimeout(() => root.classList.remove("is-pulse"), 1500);
      if (tier() === "full") spawnMeteor();
    };

    const onResize = () => {
      if (window.innerWidth === lastW && window.innerHeight === lastH) return;
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        if (alive) sync();
      }, 140);
    };

    const mq = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;

    sync();
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("resize", onResize);
    mq?.addEventListener?.("change", sync);
    const offPrefs = subscribe(sync);

    return () => {
      alive = false;
      window.clearTimeout(pulseTimer);
      window.clearTimeout(resizeTimer);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("resize", onResize);
      mq?.removeEventListener?.("change", sync);
      offPrefs();
      offFrame?.();
      root.classList.remove("is-pulse");
    };
  }, []);

  return (
    <div className="city-bg" ref={rootRef} aria-hidden="true">
      <div className="city-sky" />
      <canvas className="city-stars" ref={canvasRef} />
      <div className="city-moon" />
      <div className="city-beam city-beam--a" />
      <div className="city-beam city-beam--b" />
      <div className="city-world">
        <div className="city-tilt">
          <Layer data={FAR} variant="far" />
          <Layer data={MID} variant="mid" />
          <Layer data={NEAR} variant="near" />
        </div>
      </div>
      <div className="city-floor" />
      <div className="city-surge" />
      <div className="city-vignette" />
    </div>
  );
}
