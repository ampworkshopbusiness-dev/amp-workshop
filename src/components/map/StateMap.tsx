import { Link } from "react-router-dom";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { copy } from "../../data/copy";
import { MAP_WATERS, milesBetween, NEON_CITY, type LatLng, type Place } from "../../data/geo";
import { hasWebGL } from "../../lib/webgl";
import { prefersStill } from "../labs/webgl";
import type { MapData } from "./mapScene";
import "../../styles/baymap.css";

type Mod = typeof import("./mapScene");
type Live = ReturnType<Mod["createMapScene"]>;

interface Mark {
  key: string;
  text: string;
  at: LatLng;
  rank: number;
  kind: "town" | "water" | "city" | "I" | "U" | "S";
}

/** One number near the shop for each road that passes it, and one out along every long road. */
function shieldSpots(data: MapData, mod: Mod, base: LatLng): Mark[] {
  return data.roads.flatMap((r) => {
    let near: LatLng | null = null;
    let least = 14;
    let long: number[] = [];
    for (const p of r.p) {
      if (p.length > long.length) long = p;
      for (const q of mod.unpack(p, data.q)) {
        const at = mod.fromUv(q[0], q[1]);
        /* Not on top of the shop, and at different distances so the numbers do not pile up. */
        const d = Math.abs(milesBetween(base, at) - 9 - (Number(r.n) % 7) * 3);
        if (d < least) {
          least = d;
          near = at;
        }
      }
    }
    const pts = mod.unpack(long, data.q);
    const mid = mod.fromUv(...pts[Math.floor(pts.length / 2)]);
    const rank = r.k === "S" ? 2.6 : 1.4;
    const out: Mark[] = near ? [{ key: `${r.k}${r.n}`, text: r.n, at: near, rank, kind: r.k }] : [];
    if (milesBetween(base, mid) > 60) out.push({ key: `${r.k}${r.n}-far`, text: r.n, at: mid, rank: rank + 0.2, kind: r.k });
    return out;
  });
}

/**
 * The service area on a 3D map of California, opened on the Bay Area.
 *
 * Tap anywhere for the drive to that point. The ZIP box beside it does the same job without a
 * pointer. Without 3D the same ground is drawn flat, and everything still works.
 */
export function StateMap({
  base,
  curb,
  curbMiles,
  radiusMiles,
  probe,
  onProbe,
  tone,
  tag,
}: {
  base: Place;
  curb: Place;
  curbMiles: number;
  radiusMiles: number;
  probe: LatLng | null;
  onProbe: (p: LatLng) => void;
  /** A real color, since 3D cannot read a CSS variable. */
  tone: string;
  /** The visit fee, carried on the pin. */
  tag?: string;
}) {
  const c = copy.coverage.map;
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const frame = useRef<HTMLDivElement | null>(null);
  const labels = useRef(new Map<string, HTMLElement>());
  const live = useRef<Live | null>(null);
  const mod = useRef<Mod | null>(null);
  const [marks, setMarks] = useState<Mark[]>([]);
  const [wide, setWide] = useState(false);
  const [flat, setFlat] = useState(false);
  const [ready, setReady] = useState<"" | "3d" | "flat">("");
  const probeNow = useRef(probe);
  probeNow.current = probe;

  /** Puts every name where its place is, best names first, and hides the ones that would collide. */
  const layout = useCallback(() => {
    const box = frame.current;
    if (!box) return;
    const [w, h] = [box.clientWidth, box.clientHeight];
    const taken: [number, number, number, number][] = [];
    for (const [key, el] of labels.current) {
      const m = el.dataset;
      const p = { lat: Number(m.lat), lon: Number(m.lon) };
      const spot = live.current ? live.current.screen(p, Number(m.lift) || 0) : mod.current ? mod.current.toFlat(p) : null;
      if (!spot) {
        el.hidden = true;
        continue;
      }
      el.hidden = false;
      /* The city leans its name to the right, clear of the shop's. */
      const [x, y] = [spot[0] * w + (m.kind === "city" ? 18 : 0), spot[1] * h];
      const [ew, eh] = [el.offsetWidth, el.offsetHeight];
      const mid = m.kind === "town" ? 8 : 0;
      const at: [number, number, number, number] = [x - ew / 2 - 3, y - eh / 2 + mid - 2, x + ew / 2 + 3, y + eh / 2 + mid + 2];
      const must = key === "base" || key === "probe";
      const out = at[0] < 4 || at[2] > w - 4 || at[1] < 4 || at[3] > h - 4;
      const hit = !must && (out || taken.some((t) => at[0] < t[2] && at[2] > t[0] && at[1] < t[3] && at[3] > t[1]));
      el.style.transform = `translate(${x - ew / 2}px, ${y - eh / 2}px)`;
      el.toggleAttribute("data-off", hit);
      if (!hit) taken.push(at);
      /* Nothing is written across the little city, only above it. */
      const foot = m.kind === "city" ? live.current?.screen(p) : null;
      if (foot) taken.push([x - 44, y, x + 10, foot[1] * h + 6]);
    }
  }, []);

  useEffect(() => {
    const cv = canvas.current;
    const box = frame.current;
    if (!cv || !box) return;
    let gone = false;
    let started = false;
    let size: ResizeObserver | null = null;
    const start = async () => {
      const [m, data] = await Promise.all([
        import("./mapScene"),
        fetch("/map/california.json").then((r) => r.json() as Promise<MapData>),
      ]);
      if (gone) return;
      mod.current = m;
      const small = box.clientWidth < 700;
      if (hasWebGL()) {
        try {
          live.current = m.createMapScene(cv, data, { base, curb, radiusMiles, curbMiles }, { small, still: prefersStill(), onView: layout });
        } catch {
          live.current = null;
        }
      }
      if (!live.current) {
        cv.width = 1400;
        cv.height = Math.round(1400 / m.FLAT_SHAPE);
        box.style.aspectRatio = String(m.FLAT_SHAPE);
        const g = cv.getContext("2d");
        if (g) m.paintFlat(g, cv.width, cv.height, data, { base, curb, radiusMiles, curbMiles });
      }
      const skip = new Set([base.name]);
      setMarks(
        [
          ...data.towns.filter((t) => !skip.has(t.n)).map((t): Mark => ({ key: t.n, text: t.n, at: t, rank: t.r, kind: "town" })),
          ...MAP_WATERS.map((f): Mark => ({ key: f.name, text: f.name, at: f, rank: f.rank, kind: "water" })),
          { key: "neon", text: c.city, at: NEON_CITY, rank: 0.5, kind: "city" as const },
          ...shieldSpots(data, m, base),
        ].sort((a, b) => a.rank - b.rank),
      );
      size = new ResizeObserver(() => {
        live.current?.resize(box.clientWidth, box.clientHeight);
        layout();
      });
      size.observe(box);
      setReady(live.current ? "3d" : "flat");
      if (probeNow.current) live.current?.trip(probeNow.current, tone);
    };
    const watch = new IntersectionObserver(
      ([e]) => {
        live.current?.see(e.isIntersecting);
        if (!e.isIntersecting || started) return;
        started = true;
        /* If the map cannot load, the ZIP box beside it still answers. */
        void start().catch(() => {});
      },
      { rootMargin: "300px" },
    );
    watch.observe(box);

    /* Drag to move, one finger sideways on a phone so the page still scrolls. */
    let from: { x: number; y: number; far: number } | null = null;
    const down = (e: PointerEvent) => {
      from = { x: e.clientX, y: e.clientY, far: 0 };
    };
    const move = (e: PointerEvent) => {
      if (!from) return;
      const [dx, dy] = [e.clientX - from.x, e.clientY - from.y];
      from.far += Math.abs(dx) + Math.abs(dy);
      if (from.far > 6) live.current?.[e.shiftKey ? "turn" : "pan"](e.shiftKey ? dx * 0.006 : dx, dy);
      from.x = e.clientX;
      from.y = e.clientY;
    };
    const up = (e: PointerEvent) => {
      const f = from;
      from = null;
      if (!f || f.far > 6 || e.type === "pointercancel") return;
      const r = cv.getBoundingClientRect();
      const [x, y] = [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
      if (x < 0 || x > 1 || y < 0 || y > 1) return;
      const hit = live.current ? live.current.pick(x, y) : mod.current?.fromFlat(x, y);
      if (hit) onPick.current(hit);
    };
    cv.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      gone = true;
      watch.disconnect();
      size?.disconnect();
      cv.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      live.current?.dispose();
      live.current = null;
    };
    // The places come from the data module and never change while the page is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onPick = useRef(onProbe);
  onPick.current = onProbe;

  useEffect(() => {
    live.current?.trip(probe, tone);
  }, [probe, tone]);
  useEffect(layout, [layout, marks, probe, tag]);

  const all = useMemo(() => {
    const own: (Mark & { cls: string; lift: number })[] = [{ key: "base", text: base.name, at: base, rank: 0, kind: "town", cls: "is-base", lift: 0.68 }];
    if (probe) own.unshift({ key: "probe", text: tag ?? c.here, at: probe, rank: 0, kind: "town", cls: "is-probe", lift: 0.42 });
    return [...own, ...marks.map((m) => ({ ...m, cls: `is-${m.kind} r${Math.floor(m.rank)}`, lift: m.kind === "city" ? 0.8 : 0 }))];
  }, [base, marks, probe, tag, c.here]);
  /* Placed in this order, so the pin and the shop always win. */
  labels.current = new Map();

  return (
    <div className="bmap">
      <div className="bmap-frame" ref={frame} data-ready={ready || undefined}>
        <canvas ref={canvas} role="img" aria-label={c.label} />
        <div className="bmap-names" aria-hidden="true">
          {all.map((m) => (
            <span
              key={m.key}
              ref={(el) => {
                if (el) labels.current.set(m.key, el);
              }}
              className={m.cls}
              data-lat={m.at.lat}
              data-lon={m.at.lon}
              data-lift={m.lift}
              data-kind={m.key === "base" || m.key === "probe" ? "pin" : m.kind}
              style={m.key === "probe" ? ({ "--tone": tone } as CSSProperties) : undefined}
            >
              {m.text}
            </span>
          ))}
        </div>
        {ready === "3d" ? (
          <div className="bmap-ctl">
            <button type="button" aria-label={c.zoomIn} onClick={() => live.current?.zoom(0.6)}>
              +
            </button>
            <button type="button" aria-label={c.zoomOut} onClick={() => live.current?.zoom(1.67)}>
              −
            </button>
            <button
              type="button"
              aria-pressed={flat}
              onClick={() => {
                live.current?.flat(!flat);
                setFlat(!flat);
              }}
            >
              {flat ? "3D" : "2D"}
            </button>
            <button
              type="button"
              className="is-wide"
              onClick={() => {
                live.current?.home(!wide);
                setWide(!wide);
                setFlat(false);
              }}
            >
              {wide ? c.near : c.all}
            </button>
          </div>
        ) : null}
        {!probe && ready ? <p className="bmap-hint">{c.hint}</p> : null}
      </div>
      <ul className="bmap-key">
        <li className="k-ring">{`${radiusMiles}${c.keyRadius}`}</li>
        <li className="k-curb">{copy.coverage.legendDropoff}</li>
        <li className="k-I">{c.keyInterstate}</li>
        <li className="k-U">{c.keyUs}</li>
        <li className="k-S">{c.keyState}</li>
        <li className="k-water">{c.keyWater}</li>
        <li className="k-city">
          {c.city}: <Link to="/labs">{c.cityLink}</Link>
        </li>
      </ul>
    </div>
  );
}
