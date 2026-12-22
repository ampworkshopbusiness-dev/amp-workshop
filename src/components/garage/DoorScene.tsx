/**
 * The pictures on the two doors: a bike under hex lights, and a live voltage curve. Drawn as
 * SVG so the page opens instantly; the real 3D loads inside.
 */
export function DoorScene({ kind }: { kind: "garage" | "lab" }) {
  return kind === "garage" ? (
    <svg className="door-art" viewBox="0 0 480 300" aria-hidden="true">
      <g className="door-hex">
        {[[70, 60], [148, 60], [226, 60], [304, 60], [382, 60], [109, 127], [187, 127], [265, 127], [343, 127]].map(([x, y]) => (
          <path key={`${x}${y}`} d={`M${x} ${y - 41}l35 20v41l-35 20-35-20v-41z`} />
        ))}
      </g>
      <ellipse className="door-floor" cx="240" cy="252" rx="190" ry="24" />
      <g className="door-bike">
        <circle cx="130" cy="208" r="42" />
        <circle cx="352" cy="208" r="42" />
        <circle cx="130" cy="208" r="10" />
        <circle cx="352" cy="208" r="10" />
        <path d="M130 208l82-16 34-66 78-14 28 96M324 112l-14-34 26-6M246 126l-78 2-34-16M212 192l72 2 40-82" />
        <circle className="is-hot" cx="226" cy="190" r="17" />
        <path className="is-fill" d="M236 136l58-10-16 42-54 4z" />
      </g>
    </svg>
  ) : (
    <svg className="door-art" viewBox="0 0 480 300" aria-hidden="true">
      <g className="door-grid">
        {[60, 110, 160, 210].map((y) => (
          <path key={y} d={`M40 ${y}h400`} />
        ))}
      </g>
      <path className="door-curve is-soft" pathLength="1" d="M40 96c70 6 120 12 190 26s130 34 210 92" />
      <path className="door-curve" pathLength="1" d="M40 66c90 4 150 8 220 16s110 18 140 52 26 60 40 76" />
      <g className="door-cells">
        {Array.from({ length: 13 }, (_, i) => (
          <rect key={i} x={48 + i * 30} y="240" width="22" height="34" rx="5" style={{ animationDelay: `${i * 90}ms` }} />
        ))}
      </g>
    </svg>
  );
}
