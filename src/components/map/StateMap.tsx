import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { copy } from "../../data/copy";
import { MAP_WATERS, milesBetween, type LatLng, type Place } from "../../data/geo";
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
  kind: "town" | "water" | "I" | "U" | "S";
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
  /** Every name on the page. Kept up by the names themselves as they come and go: emptied while
      rendering instead, it stayed empty whenever React threw that render away, and the names froze. */
  const labels = useRef(new Map<string, HTMLElement>());
  const keep = (key: string) => (el: HTMLElement | null) => {
    if (!el) return;
    labels.current.set(key, el);
    return () => {
      if (labels.current.get(key) === el) labels.current.delete(key);
    };
  };
  /** How big each name is, measured once: asking again after every move made the browser restyle the page for each name. */
  const sizes = useRef(new Map<string, [number, number]>());
  const live = useRef<Live | null>(null);
  const mod = useRef<Mod | null>(null);
  const [marks, setMarks] = useState<Mark[]>([]);
  const [wide, setWide] = useState(false);
  const [flat, setFlat] = useState(false);
  const [ready, setReady] = useState<"" | "3d" | "flat">("");
  const probeNow = useRef(probe);
  probeNow.current = probe;

  const onScreen = useCallback((p: LatLng, lift = 0) => (live.current ? live.current.screen(p, lift) : (mod.current?.toFlat(p) ?? null)), []);
  /** Puts every name where its place is, best names first, and hides the ones that would collide. */
  const layout = useCallback(() => {
    const box = frame.current;
    if (!box) return;
    const [w, h] = [box.clientWidth, box.clientHeight];
    const taken: [number, number, number, number][] = [];
    for (const [key, el] of labels.current) if (!sizes.current.has(key)) sizes.current.set(key, [el.offsetWidth, el.offsetHeight]);
    for (const key of order.current) {
      const el = labels.current.get(key);
      if (!el) continue;
      const m = el.dataset;
      const p = { lat: Number(m.lat), lon: Number(m.lon) };
      const spot = onScreen(p, Number(m.lift) || 0);
      if (!spot) {
        el.toggleAttribute("data-off", true);
        continue;
      }
      const [x, y] = [spot[0] * w, spot[1] * h];
      const [ew, eh] = sizes.current.get(key) ?? [0, 0];
      const mid = m.kind === "town" ? 8 : 0;
      const at: [number, number, number, number] = [x - ew / 2 - 3, y - eh / 2 + mid - 2, x + ew / 2 + 3, y + eh / 2 + mid + 2];
      const must = key === "base" || key === "probe";
      const out = at[0] < 4 || at[2] > w - 4 || at[1] < 4 || at[3] > h - 4;
      const hit = !must && (out || taken.some((t) => at[0] < t[2] && at[2] > t[0] && at[1] < t[3] && at[3] > t[1]));
      /* A name nobody can see waits where it is. */
      if (!hit) el.style.transform = `translate(${(x - ew / 2).toFixed(1)}px, ${(y - eh / 2 + mid).toFixed(1)}px)`;
      if (hit !== el.hasAttribute("data-off")) el.toggleAttribute("data-off", hit);
      if (!hit) taken.push(at);
    }
  }, [onScreen]);

  useEffect(() => {
    const cv = canvas.current;
    const box = frame.current;
    if (!cv || !box) return;
    let gone = false;
    let started = false;
    const inView = { now: false };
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
          live.current.see(inView.now);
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
          ...shieldSpots(data, m, base),
        ].sort((a, b) => a.rank - b.rank),
      );
      size = new ResizeObserver(() => {
        sizes.current.clear();
        live.current?.resize(box.clientWidth, box.clientHeight);
        layout();
      });
      size.observe(box);
      /* The site's own typeface can arrive after the names were measured. */
      void document.fonts?.ready.then(() => {
        sizes.current.clear();
        layout();
      });
      await live.current?.ready;
      if (gone) return;
      setReady(live.current ? "3d" : "flat");
      if (probeNow.current) live.current?.trip(probeNow.current, tone);
    };
    const watch = new IntersectionObserver(
      (seen) => {
        if (started || !seen.some((e) => e.isIntersecting)) return;
        started = true;
        /* After the page itself has settled. If the map cannot load, the ZIP box beside it still answers. */
        const go = () => void (gone || start().catch(() => {}));
        if (window.requestIdleCallback) window.requestIdleCallback(go, { timeout: 1500 });
        else window.setTimeout(go, 200);
      },
      { rootMargin: "300px" },
    );
    watch.observe(box);
    /* Loaded a little early, but drawn only while some of it is on screen. */
    /* A busy page gets several reports at once, oldest first. Only the last one is true now. */
    const eyes = new IntersectionObserver((seen) => {
      inView.now = seen[seen.length - 1].isIntersecting;
      live.current?.see(inView.now);
    });
    eyes.observe(box);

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
      eyes.disconnect();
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
  useEffect(() => {
    /* The price on the pin changes its width. */
    sizes.current.delete("probe");
    layout();
  }, [layout, marks, probe, tag]);

  const all = useMemo(() => {
    const own: (Mark & { cls: string; lift: number })[] = [{ key: "base", text: base.name, at: base, rank: 0, kind: "town", cls: "is-base", lift: 0.68 }];
    if (probe) own.unshift({ key: "probe", text: tag ?? c.here, at: probe, rank: 0, kind: "town", cls: "is-probe", lift: 0.42 });
    return [...own, ...marks.map((m) => ({ ...m, cls: `is-${m.kind} r${Math.floor(m.rank)}`, lift: 0 }))];
  }, [base, marks, probe, tag, c.here]);
  /* Placed in this order, so the pin and the shop always win. */
  const order = useRef<string[]>([]);
  order.current = [...all.slice(0, probe ? 2 : 1).map((m) => m.key), ...marks.map((m) => m.key)];

  return (
    <div className="bmap">
      <div className="bmap-frame" ref={frame} data-ready={ready || undefined}>
        <canvas ref={canvas} role="img" aria-label={c.label} />
        <div className="bmap-names" aria-hidden="true">
          {all.map((m) => (
            <span
              key={m.key}
              ref={keep(m.key)}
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
        <li className="k-road">{c.keyRoad}</li>
        <li className="k-water">{c.keyWater}</li>
      </ul>
    </div>
  );
}
