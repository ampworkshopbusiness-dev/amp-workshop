import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import {
  CALIFORNIA_PATH,
  CONTEXT,
  MAP_VIEWBOX,
  STATE_CITIES,
  UNITS_PER_MILE,
  milesBetween,
  project,
  unproject,
  type LatLng,
  type Place,
} from "../../data/geo";
import { placeLabels, type LabelRequest } from "./mapLabels";
import { copy } from "../../data/copy";

interface View {
  x: number;
  y: number;
  w: number;
  h: number;
}

const FULL: View = (() => {
  const [x, y, w, h] = MAP_VIEWBOX.split(" ").map(Number);
  return { x, y, w, h };
})();

/**
 * The default frame: the Bay Area core plus the coast, centered on the base.
 *
 * Sized to the container's own aspect ratio so `meet` never letterboxes it into
 * bands of empty background. It is deliberately wider than it is tall - the map
 * lives on the home page now, and a landscape frame puts the service ring and the
 * towns around it side by side instead of stacking them. 64 × 40 units is roughly
 * 138 × 86 miles, which holds the whole bay and every named hotspot. The
 * whole-state view keeps the state's own proportions.
 */
function bayView(base: LatLng): View {
  const [bx, by] = project(base);
  const w = 64;
  const h = 40;
  return { x: bx - w / 2, y: by - h / 2, w, h };
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

const lerp = (a: View, b: View, t: number): View => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
  w: a.w + (b.w - a.w) * t,
  h: a.h + (b.h - a.h) * t,
});

/** Assumed rendered width before the first measurement lands. */
const NOMINAL_W = 560;

/**
 * Measure after the browser has laid the map out, but not on the server.
 *
 * A ResizeObserver is the right tool for a later resize, but it delivers its
 * first reading only on the next rendering pass - and a tab nobody is looking at
 * may never get one. Reading the box straight after mount keeps the marks at
 * their intended size from the first frame.
 */
const useMeasured = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * A map of the towns, with the service circle drawn on it.
 *
 * The places are named because they are the thing a reader is trying to place:
 * the town they are in, and the towns around it. What is *not* drawn is the road
 * network. Traced by hand it does not agree with the real map, and a map that
 * disagrees with the one in the reader's pocket is worse than no roads at all.
 *
 * Distances are straight lines, which the caption says, and the towns covered
 * with their exact distances are listed under the map.
 *
 * Sizes are requested in *pixels* and converted to viewBox units per frame, so the
 * marks stay the same size on a 340px-wide phone and on a desktop column. The ring
 * radius stays in geographic units - it is a distance.
 */
export function AreaMap({
  base,
  dropoff,
  dropoffMiles,
  hotspots,
  radiusMiles,
  probe,
  onProbe,
  user,
}: {
  base: Place;
  /** The curb town, drawn as a base of its own rather than as one more dot. */
  dropoff: Place;
  dropoffMiles: number;
  radiusMiles: number;
  hotspots: Place[];
  probe: LatLng | null;
  onProbe: (p: LatLng) => void;
  user: LatLng | null;
}) {
  /** The map opens on the Bay Area; the whole state is the secondary view. */
  const [zoomed, setZoomed] = useState(true);
  const [view, setView] = useState<View>(() => bayView(base));
  const [box, setBox] = useState(() => ({ w: NOMINAL_W }));
  const live = useRef<View>(view);
  const raf = useRef<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  /**
   * The map's rendered width in CSS pixels.
   *
   * The element's height follows from the frame's own aspect ratio, which the
   * style sets, so the width alone fixes the scale. Measuring the height as well
   * would go stale the moment the frame changed shape - the zoom between the Bay
   * Area and the whole state changes the height but not the width - and every
   * mark would then be sized for the frame the map just left.
   */
  const measure = () => {
    const el = svgRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.width > 40) setBox((b) => (b.w === r.width ? b : { ...b, w: r.width }));
  };

  useMeasured(() => {
    measure();
  }, []);

  useEffect(() => {
    const el = svgRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const target = zoomed ? bayView(base) : FULL;
    const start = live.current;
    const t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / 460);
      const v = lerp(start, target, ease(t));
      live.current = v;
      setView(v);
      if (t < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => {
      if (raf.current !== null) cancelAnimationFrame(raf.current);
    };
    // base is a constant from the data module; only the toggle drives this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoomed]);

  /**
   * Convert a pixel request into current viewBox units.
   *
   * The element's aspect ratio is set from the frame, so its rendered box matches
   * the viewBox and nothing is letterboxed: the scale is the width alone. Reading
   * the height instead would break the moment the frame changed shape, because
   * the zoom from the Bay Area to the whole state changes the height without
   * changing the width - and every mark would be sized for the frame just left.
   */
  const upx = view.w / box.w;
  const u = (n: number) => +(n * upx).toFixed(3);
  const [bx, by] = project(base);
  const r = +(radiusMiles * UNITS_PER_MILE).toFixed(2);
  const [dx, dy] = project(dropoff);
  const dr = +(dropoffMiles * UNITS_PER_MILE).toFixed(2);
  /**
   * The curb and the base are the same town as of 2026-12-06 - the drop-off door is the
   * address the van already leaves from. Everything below that would draw two things at
   * one pixel checks this instead of assuming the two are apart.
   */
  const curbIsBase = dropoff.name === base.name;
  /**
   * The scale bar is a round distance that fits the frame it is drawn in.
   *
   * The two frames cover very different ground - the Bay Area and the whole
   * state - so a bar chosen against the service radius would read twenty miles
   * on a map that spans six hundred. Picking it against the frame width instead
   * keeps the bar honest at either zoom, and keeps it the same size on screen.
   */
  const barMiles =
    [1, 2, 5, 10, 20, 50, 100, 200, 500].filter((m) => m * UNITS_PER_MILE <= view.w * 0.22).pop() ?? 1;
  const barUnits = +(barMiles * UNITS_PER_MILE).toFixed(2);

  function pick(e: MouseEvent<SVGSVGElement>) {
    const svg = e.currentTarget;
    const ctm = svg.getScreenCTM();
    if (!ctm) return;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const q = pt.matrixTransform(ctm.inverse());
    onProbe(unproject(q.x, q.y));
  }

  const probeXY = probe ? project(probe) : null;
  const userXY = user ? project(user) : null;

  /**
   * The towns the frame names.
   *
   * At state zoom the Bay towns collapse into one clump, so the state frame
   * names a spread of cities instead. The switch happens on the frame width
   * rather than on the button, so the names change in the middle of the zoom
   * instead of the frame emptying out and refilling.
   */
  const frameTowns = useMemo(() => {
    const named =
      view.w > 150
        ? STATE_CITIES
        : [...hotspots.map((h) => ({ name: h.name, lat: h.lat, lon: h.lon })), ...CONTEXT];
    // The curb gets a base marker of its own; an ordinary dot under it would just
    // be the same town drawn twice, once in the wrong register.
    return named.filter((t) => t.name !== dropoff.name);
  }, [dropoff.name, hotspots, view.w]);

  /**
   * The named places the map knows about, base and towns alike.
   *
   * The probe is matched against them so that a point dropped on a town can be
   * called that town instead of leaving the reader with a bare distance and no
   * name.
   */
  const namedPlaces = useMemo(() => {
    const all = [base, dropoff, ...hotspots, ...frameTowns];
    const seen = new Set<string>();
    return all.filter((p) => {
      if (seen.has(p.name)) return false;
      seen.add(p.name);
      return true;
    });
  }, [base, dropoff, frameTowns, hotspots]);

  /**
   * The town the probe is sitting on, if it is sitting on one.
   *
   * Three miles is close enough that the reader meant that place and not the
   * street beside it.
   */
  const probeMatch = useMemo(() => {
    if (!probe) return null;
    let best: { name: string; miles: number } | null = null;
    for (const p of namedPlaces) {
      const m = milesBetween(probe, p);
      if (!best || m < best.miles) best = { name: p.name, miles: m };
    }
    return best && best.miles < 3 ? best : null;
  }, [namedPlaces, probe]);

  /**
   * Names and their positions, in pixels.
   *
   * The label machine works in screen pixels because that is the space the
   * reader sees: a name is about the same length on a phone and on a desktop.
   */
  const labels = useMemo(() => {
    const scale = 1 / upx;
    const toPx = (p: [number, number]): [number, number] => [(p[0] - view.x) * scale, (p[1] - view.y) * scale];

    const towns = frameTowns
      .map((t) => ({ name: t.name, px: toPx(project(t)) }))
      .filter((t) => t.px[0] > -12 && t.px[0] < box.w + 12 && t.px[1] > -12 && t.px[1] < view.h * scale + 12);

    const basePx = toPx([bx, by]);
    const dropPx = toPx([dx, dy]);
    // The probe is standing on the curb; one name is enough.
    const onCurb = !!probe && probeMatch?.name === dropoff.name;

    const requests: LabelRequest[] = [
      {
        key: "base",
        text: base.name,
        x: basePx[0],
        y: basePx[1],
        r: 12,
        size: 12,
        priority: 0,
        tone: "base",
      },
      // Ahead of the towns and level with the probe: the curb is the thing a reader
      // is being asked to consider, so it keeps its name when space is short. Unless
      // the base already names this town, or the probe does - one name is enough.
      ...(onCurb || curbIsBase
        ? []
        : [
            {
              key: "dropoff",
              text: dropoff.name,
              x: dropPx[0],
              y: dropPx[1],
              r: 10,
              size: 12,
              priority: 1,
              tone: "dropoff" as const,
            },
          ]),
    ];

    if (probe) {
      const p = toPx(project(probe));
      const miles = milesBetween(base, probe).toFixed(0);
      requests.push({
        key: "probe",
        text: probeMatch ? `${probeMatch.name} · ${miles} mi` : `${miles} mi`,
        x: p[0],
        y: p[1],
        r: 7,
        size: 11,
        priority: 1,
        tone: "probe",
      });
    }

    for (const t of towns) {
      // The probe is standing on this town; its name goes with the probe.
      if (probeMatch && t.name === probeMatch.name) continue;
      requests.push({
        key: `town-${t.name}`,
        text: t.name,
        x: t.px[0],
        y: t.px[1],
        r: 3.4,
        size: 11,
        priority: 2,
        tone: "town",
      });
    }

    const dots = [
      { x: basePx[0], y: basePx[1], r: 12 },
      { x: dropPx[0], y: dropPx[1], r: 10 },
      ...towns.map((t) => ({ x: t.px[0], y: t.px[1], r: 3.4 })),
    ];
    if (probe) {
      const p = toPx(project(probe));
      dots.push({ x: p[0], y: p[1], r: 7 });
    }
    if (user) {
      const p = toPx(project(user));
      dots.push({ x: p[0], y: p[1], r: 7 });
    }
    // The scale bar's own label sits in the corner; a town name must not land on it.
    dots.push({
      x: (u(12) + barUnits / 2) * scale,
      y: (view.h - u(14) - u(6)) * scale,
      r: 16,
    });

    return placeLabels(requests, dots);
  }, [
    base,
    barUnits,
    box.w,
    curbIsBase,
    dx,
    dy,
    dropoff.name,
    frameTowns,
    probe,
    probeMatch,
    upx,
    user,
    view.h,
    view.x,
  ]);

  return (
    <div style={{ position: "relative" }}>
      <svg
        ref={svgRef}
        viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
        preserveAspectRatio="xMidYMid meet"
        onClick={pick}
        role="img"
        aria-label={`Map of the towns around ${base.name} with a ${radiusMiles} mile service circle drawn on it, and a ${dropoffMiles} mile circle around the ${dropoff.name} drop-off point. Tap anywhere on the map to measure how far that point is from the base.`}
        style={{
          display: "block",
          width: "100%",
          maxWidth: "100%",
          margin: "0 auto",
          aspectRatio: `${view.w} / ${view.h}`,
          background: "linear-gradient(168deg, var(--well-deep), var(--bg) 62%)",
          borderRadius: 14,
          border: "1px solid var(--line)",
          cursor: "crosshair",
          touchAction: "manipulation",
        }}
      >
        <defs>
          {/*
           * The covered area is a flat wash rather than a glow. A gradient that is
           * strongest in the middle reads as a shadow cast on the map, which is
           * exactly the wrong impression for "a place I can reach".
           */}
          <radialGradient id="area-fill" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="var(--volt)" stopOpacity="0.22" />
            <stop offset="70%" stopColor="var(--volt)" stopOpacity="0.14" />
            <stop offset="100%" stopColor="var(--volt)" stopOpacity="0.06" />
          </radialGradient>
        </defs>

        {/*
         * The coastline is drawn a shade stronger than the land fill so the shape
         * of the bay reads at a glance. Without it the outline disappears into the
         * water and the towns look like they are floating on nothing.
         */}
        <path d={CALIFORNIA_PATH} fillRule="evenodd" fill="var(--map-land)" stroke="var(--art-2)" strokeWidth={u(1.3)} />

        <circle cx={bx} cy={by} r={r} fill="url(#area-fill)" />

        <circle
          className="map-ring"
          cx={bx}
          cy={by}
          r={r}
          fill="none"
          stroke="var(--volt)"
          strokeWidth={u(1.7)}
          strokeDasharray={`${u(5)} ${u(4)}`}
        />

        {/*
         * The curb's own catchment. Amber, because the owner asked for the curb to be
         * the yellow thing on the map - which is why the tapped point moved to violet
         * rather than sharing the hue. A tighter dash than the service ring on purpose:
         * two circles mean two different promises, and the line style is the cheapest
         * way to say which is which. No wash - the mobile area is the thing that fills,
         * and a second fill would read as one bigger blob.
         */}
        <circle
          className="map-ring"
          cx={dx}
          cy={dy}
          r={dr}
          fill="none"
          stroke="var(--warn)"
          strokeWidth={u(1.2)}
          strokeDasharray={`${u(3)} ${u(3)}`}
          opacity={0.85}
        />

        {frameTowns.map((t) => {
          const [x, y] = project(t);
          // The probe is standing on this town; one marker is enough.
          if (probeMatch && t.name === probeMatch.name) return null;
          return (
            <circle
              key={t.name}
              className="map-dot-town"
              cx={x}
              cy={y}
              r={u(2.6)}
              fill="var(--muted-2)"
              stroke="var(--map-land)"
              strokeWidth={u(1)}
            />
          );
        })}

        {probeXY ? (
          <line
            className="vw-dash"
            x1={bx}
            y1={by}
            x2={probeXY[0]}
            y2={probeXY[1]}
            stroke="var(--violet)"
            strokeWidth={u(1.5)}
            strokeDasharray={`${u(4)} ${u(4)}`}
          />
        ) : null}

        <g className="map-base">
          <circle cx={bx} cy={by} r={u(11)} fill="none" stroke="var(--volt)" strokeWidth={u(1.2)} opacity={0.6} />
          <path
            d={`M${bx},${by - u(15)} L${bx + u(7)},${by} L${bx},${by + u(6.5)} L${bx - u(7)},${by} Z`}
            fill="var(--volt)"
            stroke="var(--on-volt)"
            strokeWidth={u(1.1)}
          />
        </g>

        {/*
         * The curb. In another town it gets its own filled diamond, a size smaller than
         * the base: bikes arrive there, the van leaves from here. At the base itself a
         * second diamond would only cover the first, so the curb becomes an amber outline
         * around it and the amber ring is what says "drop it here instead".
         */}
        {curbIsBase ? (
          <path
            d={`M${dx},${dy - u(18)} L${dx + u(8.6)},${dy} L${dx},${dy + u(7.8)} L${dx - u(8.6)},${dy} Z`}
            fill="none"
            stroke="var(--warn)"
            strokeWidth={u(1.5)}
          />
        ) : (
          <g className="map-base">
            <circle cx={dx} cy={dy} r={u(9)} fill="none" stroke="var(--warn)" strokeWidth={u(1.1)} opacity={0.75} />
            <path
              d={`M${dx},${dy - u(11)} L${dx + u(5.4)},${dy} L${dx},${dy + u(5)} L${dx - u(5.4)},${dy} Z`}
              fill="var(--warn)"
              stroke="var(--on-warn)"
              strokeWidth={u(1.1)}
            />
          </g>
        )}

        {userXY ? (
          <g>
            <circle className="vw-pulse" cx={userXY[0]} cy={userXY[1]} r={u(13)} fill="var(--info)" opacity={0.3} />
            <circle cx={userXY[0]} cy={userXY[1]} r={u(5.4)} fill="var(--info)" stroke="var(--on-volt)" strokeWidth={u(1.4)} />
          </g>
        ) : null}

        {probeXY ? (
          <circle
            cx={probeXY[0]}
            cy={probeXY[1]}
            r={u(5.6)}
            fill="var(--violet)"
            stroke="var(--map-land)"
            strokeWidth={u(1.3)}
          />
        ) : null}

        {labels.map((l) => (
          <text
            key={l.key}
            x={view.x + l.tx * upx}
            y={view.y + l.ty * upx}
            textAnchor={l.anchor}
            dominantBaseline="central"
            fontSize={+(l.size * upx).toFixed(3)}
            fontWeight={l.tone === "base" || l.tone === "dropoff" ? 700 : 500}
            fill={
              l.tone === "probe"
                ? "var(--violet)"
                : l.tone === "dropoff"
                  ? "var(--warn)"
                  : "var(--text)"
            }
            stroke="var(--map-land)"
            strokeWidth={+(3 * upx).toFixed(3)}
            strokeLinejoin="round"
            paintOrder="stroke"
          >
            {l.text}
          </text>
        ))}

        <g transform={`translate(${view.x + u(12)}, ${view.y + view.h - u(14)})`}>
          <line x1={0} y1={0} x2={barUnits} y2={0} stroke="var(--muted)" strokeWidth={u(1.4)} />
          <line x1={0} y1={u(-4)} x2={0} y2={u(4)} stroke="var(--muted)" strokeWidth={u(1.4)} />
          <line x1={barUnits} y1={u(-4)} x2={barUnits} y2={u(4)} stroke="var(--muted)" strokeWidth={u(1.4)} />
          <text x={barUnits / 2} y={u(-6)} fill="var(--muted)" fontSize={u(11)} textAnchor="middle">
            {`${barMiles} mi`}
          </text>
        </g>
      </svg>

      <div className="map-legend" role="group" aria-label="Map key">
        <span className="map-legend-item">
          <svg width="16" height="14" viewBox="0 0 16 14" aria-hidden="true" focusable="false">
            <path
              d="M8,1.6 L12.4,7 L8,12.4 L3.6,7 Z"
              fill="var(--volt)"
              stroke="var(--on-volt)"
              strokeWidth="1"
            />
          </svg>
          the base
        </span>
        <span className="map-legend-item">
          <svg width="18" height="14" viewBox="0 0 18 14" aria-hidden="true" focusable="false">
            <circle
              cx="9"
              cy="7"
              r="5.2"
              fill="none"
              stroke="var(--volt)"
              strokeWidth="1.6"
              strokeDasharray="3.2 2.4"
            />
          </svg>
          {radiusMiles} mile radius
        </span>
        <span className="map-legend-item">
          <svg width="18" height="14" viewBox="0 0 18 14" aria-hidden="true" focusable="false">
            {curbIsBase ? (
              // The same outline the map draws, so the key matches the mark.
              <path
                d="M9,1.2 L13.9,7 L9,12.8 L4.1,7 Z"
                fill="none"
                stroke="var(--warn)"
                strokeWidth="1.4"
              />
            ) : (
              <path d="M9,2.6 L12.6,7 L9,11.4 L5.4,7 Z" fill="var(--warn)" stroke="var(--on-warn)" strokeWidth="1" />
            )}
          </svg>
          {copy.coverage.legendDropoff}
        </span>
        <span className="map-legend-item">
          <svg width="18" height="14" viewBox="0 0 18 14" aria-hidden="true" focusable="false">
            <circle cx="9" cy="7" r="2.6" fill="var(--muted-2)" />
          </svg>
          a town
        </span>
      </div>

      <p className="muted" style={{ fontSize: 12.5, lineHeight: 1.6, margin: "9px 0 0" }}>
        Every dot is a town, placed where it is. The circle is how far I travel from the base, measured
        in a straight line. {copy.coverage.mapCurbNote}
      </p>

      <button
        type="button"
        className={zoomed ? "btn btn-primary" : "btn btn-ghost"}
        style={{ position: "absolute", top: 10, right: 10, fontSize: 12.5, padding: "7px 12px" }}
        onClick={() => setZoomed((z) => !z)}
      >
        {zoomed ? "Whole state" : "Bay Area"}
      </button>

      {!probe ? (
        <p
          className="muted"
          style={{
            position: "absolute",
            left: 12,
            top: 12,
            margin: 0,
            fontSize: 12,
            background: "color-mix(in oklab, var(--bg) 76%, transparent)",
            padding: "5px 9px",
            borderRadius: 8,
            pointerEvents: "none",
          }}
        >
          Tap the map to measure any point
        </p>
      ) : null}
    </div>
  );
}
