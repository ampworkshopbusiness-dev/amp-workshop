/**
 * The drawing on the requests panel: one bike, seen three ways. On a call through a phone, on
 * the drawing board for a custom job, and parked under a billboard for a sponsor.
 */
export function RequestScene({ kind, brand }: { kind: "video" | "custom" | "sponsor"; brand: string }) {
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
          <path className="rq-draw" pathLength={1} d="M70 10H290V52H70Z" />
          <path className="rq-draw" pathLength={1} d="M92 52V164M268 52V164" />
          <text x="180" y="39" textAnchor="middle">{brand}</text>
        </g>
      ) : null}
      <g className="rq-ink">
        <path className="rq-ground" d="M24 165H336" />
        {[110, 250].map((x) => (
          <g key={x} className="rq-wheel" style={{ transformOrigin: `${x}px 130px` }}>
            <circle cx={x} cy="130" r="34" />
            <circle cx={x} cy="130" r="27" />
            <path d={`M${x - 27} 130H${x + 27}M${x} 103V157M${x - 19} 111L${x + 19} 149M${x + 19} 111L${x - 19} 149`} />
          </g>
        ))}
        <path d="M110 130L166 116M250 130L221 62M242 131L214 66" />
        <path d="M166 120L152 82L214 72L206 110Z" />
        <path d="M100 74L122 80L170 78L208 72M221 62L206 56M232 92L280 88" />
        <circle cx="180" cy="124" r="12" />
      </g>
      {kind === "video" ? (
        <g className="rq-ink rq-hue" key="video">
          <rect className="rq-draw" pathLength={1} x="42" y="8" width="276" height="174" rx="20" />
          <path className="rq-draw" pathLength={1} d="M66 44V30H80M294 44V30H280" />
          <circle className="rq-rec" cx="180" cy="26" r="5" />
          <circle cx="180" cy="124" r="19" />
          <circle className="rq-ping" cx="180" cy="124" r="19" />
        </g>
      ) : null}
      {kind === "custom" ? (
        <g className="rq-ink rq-hue" key="custom">
          <path className="rq-draw" pathLength={1} d="M110 176H250M110 170V182M250 170V182" />
          <path className="rq-draw" pathLength={1} d="M312 56V164M306 56H318M306 164H318" />
          <path className="rq-part" d="M166 88L200 82L196 106L172 110Z" />
        </g>
      ) : null}
    </svg>
  );
}
