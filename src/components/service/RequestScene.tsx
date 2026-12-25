type Kind = "video" | "custom" | "sponsor";
/** Where each still sits in the 360 by 190 scene: x, y, width, height. */
const AT: Record<Kind, [number, number, number, number]> = {
  video: [66, 32, 220, 143.3],
  custom: [14, 13, 332, 158],
  sponsor: [103, 63, 156, 122.4],
};

/**
 * The picture on the requests panel: the game's own bike, seen three ways. On a call through a
 * phone, in parts for a custom job, and parked under a billboard for a sponsor. The bikes are
 * stills of the 3D model, so nothing 3D loads on this page.
 */
export function RequestScene({ kind, brand }: { kind: Kind; brand: string }) {
  const [x, y, width, height] = AT[kind];
  return (
    <svg className="rq-scene" viewBox="0 0 360 190" aria-hidden="true" data-kind={kind}>
      {kind === "custom" ? (
        <g className="rq-grid">
          {Array.from({ length: 11 }, (_, i) => <path key={`v${i}`} d={`M${30 + i * 30} 8V182`} />)}
          {Array.from({ length: 6 }, (_, i) => <path key={`h${i}`} d={`M8 ${20 + i * 30}H352`} />)}
        </g>
      ) : null}
      {kind === "sponsor" ? (
        <g className="rq-ink rq-hue" key="sponsor">
          <path className="rq-draw" pathLength={1} d="M48 5H312V47H48Z" />
          <path className="rq-draw" pathLength={1} d="M70 47V180M290 47V180" />
          <text x="180" y="34" textAnchor="middle">{brand}</text>
        </g>
      ) : null}
      {kind === "custom" ? null : <ellipse className="rq-shade" cx={x + width / 2} cy={y + height - 5} rx={width * 0.52} ry="7" />}
      <image key={`bike-${kind}`} className="rq-bike" href={`/img/requests/${kind}.webp`} x={x} y={y} width={width} height={height} />
      {kind === "video" ? (
        <g className="rq-ink rq-hue" key="video">
          <rect className="rq-draw" pathLength={1} x="42" y="8" width="276" height="174" rx="20" />
          <path className="rq-draw" pathLength={1} d="M58 44V26H76M302 44V26H284" />
          <circle className="rq-rec" cx="180" cy="22" r="5" />
          <circle cx="161" cy="130" r="16" />
          <circle className="rq-ping" cx="161" cy="130" r="16" />
        </g>
      ) : null}
    </svg>
  );
}
